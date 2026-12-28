from typing import Optional
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import extract_client_host, get_db
from app.schema.participant_schema import ParticipantApplyRequest, ParticipantMeResponse
from app.service import roster_service, session_service

router = APIRouter(prefix="/api/v1/participant", tags=["participant"])
PARTICIPANT_COOKIE_NAME = "lan_participant_token"
RATE_LIMIT_EXEMPT_HOSTS = {"127.0.0.1", "::1", "localhost", "testclient"}


@router.get("/me", response_model=ParticipantMeResponse)
async def get_participant_me(
    request: Request,
    lan_participant_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeResponse:
    """
    手机端锁屏重亮或页面刷新后静默恢复持久化入池资格与个人中奖核销券
    """
    hub = request.app.state.broadcast_hub
    return await session_service.get_participant_self_state(
        db=db,
        cookie_token=lan_participant_token,
        online_ids=hub.online_participant_ids,
    )


@router.post("/apply", response_model=ParticipantMeResponse)
async def apply_participant_join(
    payload: ParticipantApplyRequest,
    request: Request,
    response: Response,
    lan_participant_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeResponse:
    """提交现场扫码入池申请并写入 HttpOnly 会话绑定 Cookie"""
    # NOTE: 仅对未携带有效已有 Cookie 令牌的新设备入池请求启用同来源 IP 频次限流，回环/测试主机豁免
    has_existing_session = await roster_service.has_valid_participant_token(
        db=db,
        cookie_token=lan_participant_token,
    )
    if not has_existing_session:
        client_host = extract_client_host(request)
        if client_host and client_host not in RATE_LIMIT_EXEMPT_HOSTS:
            if not request.app.state.apply_rate_limiter.allow(client_host):
                raise HTTPException(status_code=429, detail="操作过于频繁，请稍后再试")

    try:
        person, token = await roster_service.apply_to_pool(
            db=db,
            payload=payload,
            existing_cookie_token=lan_participant_token,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    response.set_cookie(
        key=PARTICIPANT_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=86400,
        path="/",
    )

    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    pub_view = roster_service.to_public_view(person, hub.online_participant_ids)

    # NOTE: 已携带有效 Cookie 重复提交时直接返回真实个人状态（含中奖核销券），不重复广播入池事件
    if has_existing_session:
        return await session_service.get_participant_self_state(
            db=db,
            cookie_token=token,
            online_ids=hub.online_participant_ids,
        )

    if person.review_status == "approved":
        engine.register_single_approved(person)
        await hub.broadcast_to_stage(
            {"type": "participant_joined", "participant": pub_view.model_dump()}
        )
    else:
        await hub.broadcast_to_admin(
            {"type": "pending_review", "participant": pub_view.model_dump()}
        )

    session_view = await session_service.get_active_session_response(db)
    return ParticipantMeResponse(
        joined=True,
        participant=pub_view,
        tickets=[],
        session_title=session_view.title,
        allow_join=session_view.allow_join,
        require_pin=session_view.has_entry_pin,
        custom_config=session_view.custom_config,
    )
