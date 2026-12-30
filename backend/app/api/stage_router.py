from typing import Any, Dict
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_app_settings, get_db
from app.core.config import AppSettings
from app.service import session_service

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
    stage_control = getattr(request.app.state, "stage_control", None)
    return await session_service.get_stage_init_data(
        db=db,
        settings=settings,
        online_ids=hub.online_participant_ids,
        game_engine=engine,
        stage_control=stage_control,
    )
