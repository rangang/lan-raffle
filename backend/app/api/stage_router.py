from typing import Any, Dict
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_app_settings, get_db
from app.core.config import AppSettings
from app.repository import participant_repo, raffle_repo, session_repo
from app.service import network_service, raffle_service, roster_service

router = APIRouter(prefix="/api/v1/stage", tags=["stage"])


@router.get("/init")
async def get_stage_initial_state(
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """大屏投影端只读初始化同步接口（全部标识均已脱敏且不含核销码）"""
    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    session_obj = await session_repo.get_or_create_active_session(db)
    approved = await participant_repo.list_participants(db, session_obj.id, "approved")
    engine.sync_roster_cache(approved)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    online_ids = hub.online_participant_ids
    return {
        "title": session_obj.title,
        "scene_preset": session_obj.scene_preset,
        "allow_join": session_obj.allow_join,
        "join_url": net_report.join_url,
        "participants": [roster_service.to_public_view(p, online_ids) for p in approved],
        "prizes": prizes,
        "recent_winners": [
            raffle_service.to_winner_public_view(raffle_service.to_winner_admin_view(w, t, p))
            for w, t, p in win_rows[:20]
        ],
        "game": engine.build_stage_state(),
    }
