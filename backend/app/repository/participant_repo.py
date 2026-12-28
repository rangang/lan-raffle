from typing import List, Optional, Tuple
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import Participant


async def count_camps(db: AsyncSession, session_id: int) -> Tuple[int, int]:
    """
    统计当前场次红蓝阵营人数，用于新入池用户自动均衡分配阵营
    """
    rows = await db.execute(
        select(Participant.camp, func.count(Participant.id))
        .where(Participant.session_id == session_id)
        .group_by(Participant.camp)
    )
    counts = dict(rows.all())
    return int(counts.get("red", 0)), int(counts.get("blue", 0))


async def next_lucky_number(db: AsyncSession, session_id: int) -> str:
    """
    基于当前场次已有最大幸运序号 + 1 生成递增专属幸运编号（如 NO.0001），
    防止删除记录或并发写入导致编号碰撞
    """
    rows = await db.execute(
        select(Participant.lucky_number).where(Participant.session_id == session_id)
    )
    max_seq = 0
    for lucky_no in rows.scalars().all():
        if not lucky_no:
            continue
        suffix = lucky_no.split(".")[-1]
        try:
            seq_val = int(suffix)
        except ValueError:
            continue
        if seq_val > max_seq:
            max_seq = seq_val
    return f"NO.{max_seq + 1:04d}"


async def get_participant(db: AsyncSession, participant_id: int) -> Optional[Participant]:
    """
    按主键 ID 查询参与者
    """
    res = await db.execute(select(Participant).where(Participant.id == participant_id))
    return res.scalar_one_or_none()


async def find_by_identifier(
    db: AsyncSession,
    session_id: int,
    identifier_code: str,
) -> Optional[Participant]:
    """
    查询同一场次下未被驳回的同标识码参与者，用于手动新增防重校验
    """
    stmt = select(Participant).where(
        Participant.session_id == session_id,
        Participant.identifier_code == identifier_code,
        Participant.review_status != "rejected",
    )
    res = await db.execute(stmt.limit(1))
    return res.scalar_one_or_none()


async def find_by_token(db: AsyncSession, token: str) -> Optional[Participant]:
    """
    通过手机端 HttpOnly Cookie 令牌查找持久化参与者身份
    """
    res = await db.execute(select(Participant).where(Participant.session_token == token))
    return res.scalar_one_or_none()


async def find_preset_whitelist_match(
    db: AsyncSession,
    session_id: int,
    display_name: str,
    identifier_code: str,
) -> Optional[Participant]:
    """
    在提前导入且尚未绑定设备的预设白名单中精确匹配现场扫码签到的员工/学生
    """
    # NOTE: 强制精确匹配 identifier_code 并过滤未绑定记录，防止提交空标识码冒领或同名已绑定记录遮挡
    stmt = select(Participant).where(
        Participant.session_id == session_id,
        Participant.source == "preset",
        Participant.session_token.is_(None),
        Participant.display_name == display_name,
        Participant.identifier_code == identifier_code,
    )
    res = await db.execute(stmt.limit(1))
    return res.scalar_one_or_none()


async def find_occupied_identifier(
    db: AsyncSession,
    session_id: int,
    identifier_code: str,
) -> Optional[Participant]:
    """
    查询同一场次下已被非驳回状态设备绑定的小票号或标识码，用于门店防刷重复占用拦截
    """
    stmt = select(Participant).where(
        Participant.session_id == session_id,
        Participant.identifier_code == identifier_code,
        Participant.review_status != "rejected",
        Participant.session_token.is_not(None),
    )
    res = await db.execute(stmt.limit(1))
    return res.scalar_one_or_none()


async def create_participant(db: AsyncSession, entity: Participant) -> Participant:
    """
    插入新参与者记录
    """
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return entity


async def save_participant(db: AsyncSession, entity: Participant) -> Participant:
    """
    持久化参与者信息修改
    """
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return entity


async def delete_participant(db: AsyncSession, entity: Participant, commit: bool = True) -> None:
    """
    删除参与者记录，支持由调用方与外键清理在同一事务中提交
    """
    await db.delete(entity)
    if commit:
        await db.commit()
    else:
        await db.flush()


async def list_participants(
    db: AsyncSession,
    session_id: int,
    status_filter: Optional[str] = None,
) -> List[Participant]:
    """
    按场次查询参与者列表
    """
    stmt = select(Participant).where(Participant.session_id == session_id)
    if status_filter is not None:
        stmt = stmt.where(Participant.review_status == status_filter)
    stmt = stmt.order_by(Participant.id.asc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def batch_update_review_status(
    db: AsyncSession,
    session_id: int,
    participant_ids: List[int],
    new_status: str,
) -> int:
    """
    批量更新待审核申请状态（一键通过或驳回）
    """
    res = await db.execute(
        update(Participant)
        .where(Participant.session_id == session_id, Participant.id.in_(participant_ids))
        .values(review_status=new_status)
    )
    await db.commit()
    return int(res.rowcount or 0)


async def boost_camp_weight(db: AsyncSession, session_id: int, winning_camp: str) -> None:
    """
    红蓝拔河获胜阵营全员解锁双倍抽奖权重
    """
    await db.execute(
        update(Participant)
        .where(
            Participant.session_id == session_id,
            Participant.camp == winning_camp,
            Participant.review_status == "approved",
        )
        .values(weight_bonus=2)
    )
    await db.commit()
