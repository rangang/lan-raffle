import json
from typing import Any, Dict, List
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import GameRound


async def archive_game_round(
    db: AsyncSession,
    session_id: int,
    game_type: str,
    summary: Dict[str, Any],
) -> GameRound:
    """
    在游戏回合结束的瞬间执行一次事务落盘，避免游戏高频交互期写库锁表
    """
    entity = GameRound(
        session_id=session_id,
        game_type=game_type,
        status="finished",
        summary_json=json.dumps(summary, ensure_ascii=False),
    )
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return entity


async def list_game_rounds(db: AsyncSession, session_id: int) -> List[GameRound]:
    """
    按 ID 升序查询本场次全部已归档互动游戏回合
    """
    res = await db.execute(
        select(GameRound)
        .where(GameRound.session_id == session_id)
        .order_by(GameRound.id.asc())
    )
    return list(res.scalars().all())
