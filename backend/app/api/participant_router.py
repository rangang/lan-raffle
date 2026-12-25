from typing import Optional
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_db
from app.repository import raffle_repo, session_repo
from app.schema.participant_schema import (
    ParticipantApplyRequest,
    ParticipantMeResponse,
    ParticipantSelfTicket,
)
from app.service import auth_service, roster_service

router = APIRouter(prefix="/api/v1/participant", tags=["participant"])
PARTICIPANT_COOKIE_NAME = "lan_participant_token"


@router.get("/me", response_model=ParticipantMeResponse)
async def get_participant_me(
    request: Request,
    lan_participant_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeResponse:
    """
    手机端锁屏重亮或页面刷新后静默恢复持久化入池资格与个人中奖核销券
    """
    session_obj = await session_repo.get_or_create_active_session(db)
    person = await auth_service.resolve_participant_by_cookie(db, lan_participant_token)
    if person is None or person.session_id != session_obj.id:
        return ParticipantMeResponse(
            joined=False,
            session_title=session_obj.title,
            allow_join=session_obj.allow_join,
            require_pin=bool(session_obj.entry_pin),
        )

    hub = request.app.state.broadcast_hub
    win_rows = await raffle_repo.list_win_details(db, session_obj.id, person.id)
    tickets = [
        ParticipantSelfTicket(
            win_record_id=rec.id,
            prize_name=prize.name,
            reward_desc=prize.reward_desc,
            status=rec.status,
            redemption_code=rec.redemption_code,
        )
        for rec, prize, _ in win_rows
    ]
    return ParticipantMeResponse(
        joined=True,
        participant=roster_service.to_public_view(person, hub.online_participant_ids),
        tickets=tickets,
        session_title=session_obj.title,
        allow_join=session_obj.allow_join,
        require_pin=bool(session_obj.entry_pin),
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

    if person.review_status == "approved":
        engine.register_single_approved(person)
        await hub.broadcast_to_stage(
            {"type": "participant_joined", "participant": pub_view.model_dump()}
        )
    else:
        await hub.broadcast_to_admin(
            {"type": "pending_review", "participant": pub_view.model_dump()}
        )

    session_obj = await session_repo.get_or_create_active_session(db)
    return ParticipantMeResponse(
        joined=True,
        participant=pub_view,
        tickets=[],
        session_title=session_obj.title,
        allow_join=session_obj.allow_join,
        require_pin=bool(session_obj.entry_pin),
    )
