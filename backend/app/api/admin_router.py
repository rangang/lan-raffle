from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Cookie, Depends, File, Form, Header, HTTPException, Request, Response, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import extract_client_host, get_app_settings, get_db
from app.core.config import AppSettings
from app.schema.game_schema import GameDirectorCommand, StageGameStateView
from app.schema.participant_schema import (
    ParticipantAdminUpdateRequest,
    ParticipantAdminView,
    ParticipantManualAddRequest,
    RosterReviewRequest,
)
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    PrizeTierUpdateRequest,
    PrizeTierView,
    RaffleDrawRequest,
    RedeemCodeRequest,
    WinnerAdminView,
)
from app.schema.session_schema import (
    BenchmarkReport,
    BenchmarkRequest,
    CustomBrandingConfig,
    SessionResponse,
    SessionUpdateRequest,
    SnapshotRestoreRequest,
    StageControlState,
    StageControlUpdateRequest,
)
from app.service import (
    auth_service,
    loadtest_service,
    media_service,
    raffle_service,
    report_service,
    roster_service,
    session_service,
)

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
HOST_COOKIE_NAME = "lan_host_token"
MAX_ROSTER_UPLOAD_BYTES = 10 * 1024 * 1024


def _translate_service_error(exc: Exception) -> HTTPException:
    """将服务层业务或权限异常转换为对应 HTTP 状态码"""
    if isinstance(exc, PermissionError):
        return HTTPException(status_code=403, detail=str(exc))
    if isinstance(exc, FileNotFoundError):
        return HTTPException(status_code=404, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.post("/bootstrap-cookie")
async def bootstrap_host_cookie(
    request: Request,
    response: Response,
    x_bootstrap_token: Optional[str] = Header(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, bool]:
    """
    本机桌面主控窗口启动握手，将进程环境变量密钥转换为安全 HttpOnly Cookie，避免前端存储敏感 Token
    """
    try:
        auth_service.verify_host_admin(extract_client_host(request), x_bootstrap_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    response.set_cookie(
        key=HOST_COOKIE_NAME,
        value=settings.host_admin_token,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return {"authenticated": True}


@router.get("/dashboard")
async def get_admin_dashboard(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """获取导播控制台全景聚合看板数据"""
    hub = request.app.state.broadcast_hub
    game_engine = request.app.state.game_engine
    stage_control = getattr(request.app.state, "stage_control", None)
    try:
        return await session_service.get_admin_dashboard_data(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            online_ids=hub.online_participant_ids,
            game_state=game_engine.build_stage_state(),
            stage_control=stage_control,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc


@router.put("/stage/control", response_model=StageControlState)
async def update_stage_control_endpoint(
    payload: StageControlUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> StageControlState:
    """主控台遥控大屏显示模式、元素显隐、音频开关与收起中奖特写"""
    current: StageControlState = getattr(request.app.state, "stage_control", StageControlState())
    try:
        updated = session_service.update_stage_control(
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            current=current,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    request.app.state.stage_control = updated
    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_stage(
        {
            "type": "stage_control",
            "control": updated.model_dump(),
            "dismiss_spotlight": payload.dismiss_spotlight,
        }
    )
    await hub.broadcast_to_admin(
        {
            "type": "stage_control",
            "control": updated.model_dump(),
        }
    )
    return updated


@router.put("/session", response_model=SessionResponse)
async def update_session_config(
    payload: SessionUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> SessionResponse:
    """更新场次入池模式、PIN 口令与首选网卡 IP"""
    try:
        updated_view, join_url = await session_service.update_session_settings(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_stage(
        {"type": "session_updated", "title": updated_view.title, "join_url": join_url}
    )
    await hub.broadcast_compact_to_participants({"type": "session_updated"})
    return updated_view


@router.patch("/session", response_model=SessionResponse)
async def patch_session_config(
    payload: SessionUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> SessionResponse:
    """兼容 PATCH 语义更新场次配置并同步广播至大屏与手机端"""
    return await update_session_config(
        payload=payload,
        request=request,
        lan_host_token=lan_host_token,
        db=db,
        settings=settings,
    )


@router.put("/custom-config", response_model=SessionResponse)
async def update_custom_branding_config_endpoint(
    payload: CustomBrandingConfig,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> SessionResponse:
    """更新自定义品牌视觉、本地音轨与动态敏感词表，并通知大屏热刷新"""
    try:
        updated_view = await session_service.update_custom_branding_config(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_stage({"type": "session_updated"})
    await hub.broadcast_compact_to_participants({"type": "session_updated"})
    return updated_view


@router.post("/media/upload")
async def upload_local_media_endpoint(
    request: Request,
    category: str = Form("image"),
    file: UploadFile = File(...),
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, str]:
    """上传离线本地图片/音频资源（先鉴权、再按类别限流读取防内存 DoS）"""
    client_host = extract_client_host(request)
    try:
        auth_service.verify_host_admin(client_host, lan_host_token, settings)
        max_bytes = media_service.get_max_upload_bytes(category)
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    # NOTE: 按类别上限多读 1 字节以快速拦截超限大文件，避免打爆内存
    raw_bytes = await file.read(max_bytes + 1)
    try:
        return await media_service.save_uploaded_media(
            settings=settings,
            client_host=client_host,
            admin_token=lan_host_token,
            category=category,
            filename=file.filename or "",
            raw_bytes=raw_bytes,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


@router.get("/media/list")
async def list_uploaded_media_endpoint(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, List[Dict[str, Any]]]:
    """列出已上传的离线图片与音频资源清单（按修改时间倒序）"""
    try:
        return await media_service.list_uploaded_media(
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc


@router.delete("/media/{filename}")
async def delete_uploaded_media_endpoint(
    filename: str,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """删除指定的本地已上传媒体文件"""
    try:
        return await media_service.delete_uploaded_media(
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            filename=filename,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


@router.get("/roster/template")
async def download_roster_template_endpoint(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Response:
    """下载标准 Excel (.xlsx) 名单导入模板"""
    try:
        xlsx_bytes, filename = await roster_service.export_roster_template(
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/roster/import-excel")
async def import_roster_excel(
    request: Request,
    file: UploadFile = File(...),
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, int]:
    """上传并导入 Excel (.xlsx) 名单（先鉴权、后限流读取，防止未授权大文件打爆内存）"""
    client_host = extract_client_host(request)
    try:
        auth_service.verify_host_admin(client_host, lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    # NOTE: 最多读取 10MB + 1 字节，超限立即拒绝，避免恶意大文件消耗内存
    raw_bytes = await file.read(MAX_ROSTER_UPLOAD_BYTES + 1)
    if len(raw_bytes) > MAX_ROSTER_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="上传文件大小不能超过 10MB")

    try:
        count = await roster_service.import_roster_file(
            db=db,
            settings=settings,
            client_host=client_host,
            admin_token=lan_host_token,
            filename=file.filename or "roster.xlsx",
            raw_bytes=raw_bytes,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    # NOTE: 名单导入完成后同步刷新内存游戏引擎缓存，确保导入的已通过人员可直接参与互动游戏
    approved = await session_service.get_approved_participants(db)
    request.app.state.game_engine.sync_roster_cache(approved)
    await request.app.state.broadcast_hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"imported_count": count}


@router.post("/roster/review")
async def review_roster_applications(
    payload: RosterReviewRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, int]:
    """批量通过或驳回现场入池申请并同步刷新内存游戏名单缓存"""
    try:
        updated = await roster_service.review_applications(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    # NOTE: 审核通过后同步刷新内存游戏引擎名单缓存，确保新通过观众立即可参与互动游戏
    approved = await session_service.get_approved_participants(db)
    request.app.state.game_engine.sync_roster_cache(approved)

    hub = request.app.state.broadcast_hub
    for pid in payload.participant_ids:
        await hub.unicast_to_participant(
            pid,
            {"type": "review_result", "approved": payload.approve},
        )
        if not payload.approve:
            # NOTE: 审核驳回时立即踢断该用户活跃 WS 连接，阻断后续互动指令上报
            await hub.disconnect_participant(pid, code=4403, reason="review_rejected")
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    await hub.broadcast_to_admin({"type": "roster_refreshed"})
    return {"updated_count": updated}


@router.post("/roster/add", response_model=ParticipantAdminView)
async def manual_add_participant_endpoint(
    payload: ParticipantManualAddRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> ParticipantAdminView:
    """导播手动新增现场嘉宾并同步刷新内存名单缓存"""
    hub = request.app.state.broadcast_hub
    try:
        created = await roster_service.manual_add_participant(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
            online_ids=hub.online_participant_ids,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    approved = await session_service.get_approved_participants(db)
    request.app.state.game_engine.sync_roster_cache(approved)
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    await hub.broadcast_to_admin({"type": "roster_refreshed"})
    return created


@router.patch("/roster/{participant_id}", response_model=ParticipantAdminView)
async def update_participant_endpoint(
    participant_id: int,
    payload: ParticipantAdminUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> ParticipantAdminView:
    """导播编辑嘉宾姓名、分组、阵营或权重并同步刷新内存名单缓存"""
    hub = request.app.state.broadcast_hub
    try:
        updated = await roster_service.update_participant(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            participant_id=participant_id,
            payload=payload,
            online_ids=hub.online_participant_ids,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    approved = await session_service.get_approved_participants(db)
    request.app.state.game_engine.sync_roster_cache(approved)
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    await hub.broadcast_to_admin({"type": "roster_refreshed"})
    return updated


@router.delete("/roster/{participant_id}")
async def delete_participant_endpoint(
    participant_id: int,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """导播从名单踢出嘉宾、断开其活跃 WS 连接并刷新缓存"""
    hub = request.app.state.broadcast_hub
    try:
        await roster_service.delete_participant(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            participant_id=participant_id,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.disconnect_participant(participant_id, code=4403, reason="access_revoked")
    approved = await session_service.get_approved_participants(db)
    request.app.state.game_engine.sync_roster_cache(approved)
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    await hub.broadcast_to_admin({"type": "roster_refreshed"})
    return {"deleted": True, "participant_id": participant_id}


@router.post("/prizes", response_model=PrizeTierView)
async def create_prize_endpoint(
    payload: PrizeTierCreateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> PrizeTierView:
    """新增奖项"""
    try:
        return await raffle_service.create_prize(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


@router.patch("/prizes/{prize_id}", response_model=PrizeTierView)
async def update_prize_endpoint(
    prize_id: int,
    payload: PrizeTierUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> PrizeTierView:
    """编辑奖项配置并广播至控制台与大屏"""
    try:
        updated = await raffle_service.update_prize(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            prize_id=prize_id,
            payload=payload,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_admin({"type": "session_updated"})
    await hub.broadcast_to_stage({"type": "session_updated"})
    return updated


@router.delete("/prizes/{prize_id}")
async def delete_prize_endpoint(
    prize_id: int,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """删除未产生中奖记录的奖项并广播至控制台与大屏"""
    try:
        await raffle_service.delete_prize(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            prize_id=prize_id,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_admin({"type": "session_updated"})
    await hub.broadcast_to_stage({"type": "session_updated"})
    return {"deleted": True, "prize_id": prize_id}


@router.post("/prizes/{prize_id}/reset")
async def reset_prize_wins_endpoint(
    prize_id: int,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """清空指定奖项的全部中奖记录、释放名额并向大屏与手机端广播刷新"""
    try:
        cleared_count = await raffle_service.reset_prize_wins(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            prize_id=prize_id,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_admin({"type": "session_updated"})
    await hub.broadcast_to_stage({"type": "session_updated", "dismiss_spotlight": True})
    await hub.broadcast_compact_to_participants({"type": "session_updated"})
    return {"reset": True, "prize_id": prize_id, "cleared_count": cleared_count}


@router.post("/raffle/reset")
async def reset_all_raffle_wins_endpoint(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """一键清空当前场次所有奖项的中奖记录、释放全部名额并广播三端同步刷新"""
    try:
        cleared_count = await raffle_service.reset_all_session_wins(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    await hub.broadcast_to_admin({"type": "session_updated"})
    await hub.broadcast_to_stage({"type": "session_updated", "dismiss_spotlight": True})
    await hub.broadcast_compact_to_participants({"type": "session_updated"})
    return {"reset": True, "cleared_count": cleared_count}


@router.post("/raffle/draw", response_model=List[WinnerAdminView])
async def draw_raffle_winners(
    payload: RaffleDrawRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> List[WinnerAdminView]:
    """执行服务端权威开奖，向大屏广播脱敏定格卡片，并向中奖手机精准单播 6 位防伪核销码"""
    hub = request.app.state.broadcast_hub
    try:
        winners = await raffle_service.draw_winners(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
            online_participant_ids=hub.online_participant_ids,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage(
        {
            "type": "raffle_winners",
            "winners": [raffle_service.to_winner_public_view(w).model_dump() for w in winners],
        }
    )
    await hub.broadcast_to_admin({"type": "raffle_winners"})
    for win in winners:
        await hub.unicast_to_participant(
            win.participant_id,
            {
                "type": "personal_win",
                "ticket": {
                    "win_record_id": win.win_record_id,
                    "prize_name": win.prize_name,
                    "reward_desc": win.reward_desc,
                    "status": win.status,
                    "redemption_code": win.redemption_code,
                },
            },
        )
    return winners


@router.post("/raffle/forfeit-redraw", response_model=WinnerAdminView)
async def forfeit_and_redraw_endpoint(
    payload: ForfeitRedrawRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> WinnerAdminView:
    """缺席作废并立刻补抽 1 人，同时向原被弃权者与新补抽者推送实时状态"""
    hub = request.app.state.broadcast_hub
    try:
        replacement, original_participant_id = (
            await raffle_service.forfeit_and_redraw_with_origin(
                db=db,
                settings=settings,
                client_host=extract_client_host(request),
                admin_token=lan_host_token,
                payload=payload,
                online_participant_ids=hub.online_participant_ids,
            )
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage(
        {
            "type": "raffle_winners",
            "winners": [raffle_service.to_winner_public_view(replacement).model_dump()],
        }
    )
    await hub.send_to_participant(
        original_participant_id,
        {
            "type": "ticket_forfeited",
            "win_record_id": payload.win_record_id,
        },
    )
    await hub.unicast_to_participant(
        replacement.participant_id,
        {
            "type": "personal_win",
            "ticket": {
                "win_record_id": replacement.win_record_id,
                "prize_name": replacement.prize_name,
                "reward_desc": replacement.reward_desc,
                "status": replacement.status,
                "redemption_code": replacement.redemption_code,
            },
        },
    )
    return replacement


@router.post("/raffle/redeem", response_model=WinnerAdminView)
async def redeem_code_endpoint(
    payload: RedeemCodeRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> WinnerAdminView:
    """核销 6 位中奖验证码并向中奖者手机实时单播核销完成状态"""
    try:
        redeemed = await raffle_service.redeem_winner_code(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await request.app.state.broadcast_hub.unicast_to_participant(
        redeemed.participant_id,
        {
            "type": "ticket_redeemed",
            "win_record_id": redeemed.win_record_id,
            "redemption_code": redeemed.redemption_code,
        },
    )
    return redeemed


@router.post("/game/command", response_model=StageGameStateView)
async def control_game_endpoint(
    payload: GameDirectorCommand,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> StageGameStateView:
    """导播切换与控制三大互动游戏"""
    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    try:
        state_view = await engine.execute_director_command(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            cmd=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage({"type": "game_state", "state": state_view.model_dump()})
    await hub.broadcast_compact_to_participants(engine.build_compact_mobile_frame())
    return state_view


@router.post("/snapshots/restore")
async def restore_snapshot_endpoint(
    payload: SnapshotRestoreRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, bool]:
    """一键从本地时间戳快照恢复全部现场进度并同步刷新内存名单缓存"""
    try:
        approved = await session_service.restore_snapshot_by_name(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            snapshot_name=payload.snapshot_name,
        )
    except (PermissionError, FileNotFoundError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    request.app.state.game_engine.sync_roster_cache(approved)
    await request.app.state.broadcast_hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"restored": True}


@router.get("/reports/export")
async def export_session_report_endpoint(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Response:
    """导出当前活动全景复盘多 Sheet Excel (.xlsx) 报表"""
    try:
        xlsx_bytes, filename = await report_service.export_session_report_xlsx(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/system/benchmark", response_model=BenchmarkReport)
async def run_system_benchmark_endpoint(
    payload: BenchmarkRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> BenchmarkReport:
    """运行隔离沙箱内的千人级虚拟观众并发协程压测自检"""
    try:
        return await loadtest_service.run_virtual_audience_benchmark(
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc
