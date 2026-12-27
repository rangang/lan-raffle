from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import EventSession
from app.schema.session_schema import SessionUpdateRequest


async def get_or_create_active_session(db: AsyncSession) -> EventSession:
    """
    获取当前活跃场次；首次启动数据库为空时自动初始化默认场次
    """
    result = await db.execute(select(EventSession).order_by(EventSession.id.asc()).limit(1))
    session_obj = result.scalar_one_or_none()
    if session_obj is None:
        session_obj = EventSession(
            title="2026 盛典局域网互动抽奖",
            scene_preset="annual_party",
            join_mode="open",
            expected_capacity=200,
            allow_join=True,
        )
        db.add(session_obj)
        await db.commit()
        await db.refresh(session_obj)
    return session_obj


async def update_active_session(
    db: AsyncSession,
    session_obj: EventSession,
    payload: SessionUpdateRequest,
) -> EventSession:
    """
    持久化更新场次设置
    """
    session_obj.title = payload.title
    session_obj.scene_preset = payload.scene_preset
    session_obj.join_mode = payload.join_mode
    session_obj.entry_pin = payload.entry_pin
    session_obj.expected_capacity = payload.expected_capacity
    session_obj.allow_join = payload.allow_join
    session_obj.preferred_ip = payload.preferred_ip
    await db.commit()
    await db.refresh(session_obj)
    return session_obj


async def update_custom_config_json(
    db: AsyncSession,
    session_obj: EventSession,
    custom_config_json: str,
) -> EventSession:
    """
    持久化更新场次自定义品牌/音轨/敏感词配置 JSON
    """
    session_obj.custom_config_json = custom_config_json
    await db.commit()
    await db.refresh(session_obj)
    return session_obj
