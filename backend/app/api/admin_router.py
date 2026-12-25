from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Cookie, Depends, File, Header, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import extract_client_host, get_app_settings, get_db
from app.core.config import AppSettings
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.game_schema import GameDirectorCommand, StageGameStateView
from app.schema.participant_schema import RosterReviewRequest
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    PrizeTierView,
    RaffleDrawRequest,
    RedeemCodeRequest,
    WinnerAdminView,
)
from app.schema.session_schema import SessionResponse, SessionUpdateRequest
from app.service import auth_service, network_service, raffle_service, roster_service

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
HOST_COOKIE_NAME = "lan_host_token"


class SnapshotRestoreRequest(BaseModel):
    """快照恢复请求"""

    snapshot_name: str


def _translate_service_error(exc: Exception) -> HTTPException:
    """将服务层业务或权限异常转换为对应 HTTP 状态码"""
    if isinstance(exc, PermissionError):
        return HTTPException(status_code=403, detail=str(exc))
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
    try:
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    game_engine = request.app.state.game_engine
    session_obj = await session_repo.get_or_create_active_session(db)
    participants = await participant_repo.list_participants(db, session_obj.id)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    online_ids = hub.online_participant_ids
    return {
        "session": SessionResponse(
            id=session_obj.id,
            title=session_obj.title,
            scene_preset=session_obj.scene_preset,  # type: ignore[arg-type]
            join_mode=session_obj.join_mode,  # type: ignore[arg-type]
            has_entry_pin=bool(session_obj.entry_pin),
            entry_pin_preview=session_obj.entry_pin,
            expected_capacity=session_obj.expected_capacity,
            allow_join=session_obj.allow_join,
            preferred_ip=session_obj.preferred_ip,
        ),
        "network": net_report,
        "roster": [roster_service.to_admin_view(p, online_ids) for p in participants],
        "prizes": prizes,
        "winners": [raffle_service.to_winner_admin_view(w, t, p) for w, t, p in win_rows],
        "game": game_engine.build_stage_state(),
        "online_count": len(online_ids),
        "snapshots": snapshot_repo.list_snapshots(settings.snapshot_dir),
    }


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
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    session_obj = await session_repo.get_or_create_active_session(db)
    updated = await session_repo.update_active_session(db, session_obj, payload)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=updated.expected_capacity,
        preferred_ip=updated.preferred_ip,
    )
    await request.app.state.broadcast_hub.broadcast_to_stage(
        {"type": "session_updated", "title": updated.title, "join_url": net_report.join_url}
    )
    return SessionResponse(
        id=updated.id,
        title=updated.title,
        scene_preset=updated.scene_preset,  # type: ignore[arg-type]
        join_mode=updated.join_mode,  # type: ignore[arg-type]
        has_entry_pin=bool(updated.entry_pin),
        entry_pin_preview=updated.entry_pin,
        expected_capacity=updated.expected_capacity,
        allow_join=updated.allow_join,
        preferred_ip=updated.preferred_ip,
    )


@router.post("/roster/import-excel")
async def import_roster_excel(
    request: Request,
    file: UploadFile = File(...),
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, int]:
    """上传并导入 Excel/CSV 名单"""
    raw_bytes = await file.read()
    try:
        count = await roster_service.import_roster_file(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            filename=file.filename or "roster.xlsx",
            raw_bytes=raw_bytes,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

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
    """批量通过或驳回现场入池申请"""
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

    hub = request.app.state.broadcast_hub
    for pid in payload.participant_ids:
        await hub.unicast_to_participant(
            pid,
            {"type": "review_result", "approved": payload.approve},
        )
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"updated_count": updated}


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
    """缺席作废并立刻补抽 1 人"""
    hub = request.app.state.broadcast_hub
    try:
        replacement = await raffle_service.forfeit_and_redraw(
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
            "winners": [raffle_service.to_winner_public_view(replacement).model_dump()],
        }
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
    """核销 6 位中奖验证码"""
    try:
        return await raffle_service.redeem_winner_code(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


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
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    # NOTE: 严格校验文件名格式与解析后的父目录，杜绝任何形式的路径穿越读取
    raw_name = payload.snapshot_name
    safe_name = Path(raw_name).name
    if (
        raw_name != safe_name
        or not safe_name.startswith("snapshot_")
        or not safe_name.endswith(".json")
    ):
        raise HTTPException(status_code=400, detail="非法快照文件名")

    snapshot_root = settings.snapshot_dir.resolve()
    target_path = (snapshot_root / safe_name).resolve()
    if target_path.parent != snapshot_root:
        raise HTTPException(status_code=400, detail="非法快照路径")

    try:
        await snapshot_repo.restore_from_snapshot(db, target_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    # NOTE: 快照恢复后必须立即刷新内存游戏引擎的已审核名单缓存，避免内存与数据库脱节
    session_obj = await session_repo.get_or_create_active_session(db)
    approved = await participant_repo.list_participants(db, session_obj.id, "approved")
    request.app.state.game_engine.sync_roster_cache(approved)

    await request.app.state.broadcast_hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"restored": True}
