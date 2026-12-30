from datetime import datetime, timezone
from typing import List, Optional, Set, Tuple
from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import Participant, PrizeTier, WinRecord


async def create_prize_tier(db: AsyncSession, prize: PrizeTier) -> PrizeTier:
    """创建奖项"""
    db.add(prize)
    await db.commit()
    await db.refresh(prize)
    return prize


async def get_prize_tier(db: AsyncSession, prize_tier_id: int) -> Optional[PrizeTier]:
    """按 ID 查询奖项"""
    res = await db.execute(select(PrizeTier).where(PrizeTier.id == prize_tier_id))
    return res.scalar_one_or_none()


async def update_prize_tier(db: AsyncSession, prize: PrizeTier) -> PrizeTier:
    """持久化奖项修改"""
    db.add(prize)
    await db.commit()
    await db.refresh(prize)
    return prize


async def delete_prize_tier(db: AsyncSession, prize: PrizeTier) -> None:
    """删除未产生中奖记录的奖项"""
    await db.delete(prize)
    await db.commit()


async def list_prize_tiers(db: AsyncSession, session_id: int) -> List[PrizeTier]:
    """查询场次下全部奖项"""
    res = await db.execute(
        select(PrizeTier)
        .where(PrizeTier.session_id == session_id)
        .order_by(PrizeTier.sort_order.asc(), PrizeTier.id.asc())
    )
    return list(res.scalars().all())


async def get_excluded_winner_participant_ids(
    db: AsyncSession,
    session_id: int,
    prize_tier_id: int,
    allow_repeat_win: bool,
) -> Set[int]:
    """
    查询需要排他的已中奖参与者 ID 集合（含已作废弃奖者亦不可在同一轮重复抽中）
    """
    stmt = select(WinRecord.participant_id).where(WinRecord.session_id == session_id)
    if allow_repeat_win:
        # NOTE: 即便阳光普照允许跨奖项叠加，同一奖项内仍排他防重
        stmt = stmt.where(WinRecord.prize_tier_id == prize_tier_id)
    res = await db.execute(stmt)
    return set(res.scalars().all())


async def count_valid_wins_for_tier(db: AsyncSession, prize_tier_id: int) -> int:
    """统计某奖项当前有效（含已核销、不含已缺席作废）中奖人数"""
    res = await db.execute(
        select(func.count(WinRecord.id)).where(
            WinRecord.prize_tier_id == prize_tier_id,
            WinRecord.status.in_(("valid", "redeemed")),
        )
    )
    return int(res.scalar_one() or 0)


async def count_all_wins_for_tier(db: AsyncSession, prize_tier_id: int) -> int:
    """统计某奖项关联的全部中奖记录数（含有效、已核销与已作废），用于删除前完整性校验"""
    res = await db.execute(
        select(func.count(WinRecord.id)).where(WinRecord.prize_tier_id == prize_tier_id)
    )
    return int(res.scalar_one() or 0)


async def count_active_wins_for_participant(db: AsyncSession, participant_id: int) -> int:
    """统计指定嘉宾有效或已核销的中奖记录数，防止误删中奖人员"""
    res = await db.execute(
        select(func.count(WinRecord.id)).where(
            WinRecord.participant_id == participant_id,
            WinRecord.status.in_(("valid", "redeemed")),
        )
    )
    return int(res.scalar_one() or 0)


async def delete_forfeited_wins_for_participant(
    db: AsyncSession,
    participant_id: int,
    commit: bool = False,
) -> int:
    """清理指定嘉宾名下已作废的中奖记录，保障删除嘉宾时外键引用完整性"""
    res = await db.execute(
        delete(WinRecord).where(
            WinRecord.participant_id == participant_id,
            WinRecord.status == "forfeited",
        )
    )
    if commit:
        await db.commit()
    else:
        await db.flush()
    return int(res.rowcount or 0)


async def delete_wins_for_tier(
    db: AsyncSession,
    session_id: int,
    prize_tier_id: int,
) -> int:
    """清空指定奖项下全部中奖记录（含有效、已核销与已作废），释放全部名额"""
    res = await db.execute(
        delete(WinRecord).where(
            WinRecord.session_id == session_id,
            WinRecord.prize_tier_id == prize_tier_id,
        )
    )
    await db.commit()
    return int(res.rowcount or 0)


async def delete_all_wins_for_session(
    db: AsyncSession,
    session_id: int,
) -> int:
    """清空当前场次下全部奖项的中奖记录，保留名单与奖项配置"""
    res = await db.execute(
        delete(WinRecord).where(WinRecord.session_id == session_id)
    )
    await db.commit()
    return int(res.rowcount or 0)


async def save_win_records(
    db: AsyncSession,
    records: List[WinRecord],
    commit: bool = True,
) -> List[WinRecord]:
    """批量事务写入中奖记录，支持由调用方统一控制事务提交"""
    db.add_all(records)
    if commit:
        await db.commit()
        for item in records:
            await db.refresh(item)
    else:
        await db.flush()
    return records


async def get_win_record(db: AsyncSession, win_record_id: int) -> Optional[WinRecord]:
    """按 ID 获取单条中奖记录"""
    res = await db.execute(select(WinRecord).where(WinRecord.id == win_record_id))
    return res.scalar_one_or_none()


async def mark_win_forfeited(
    db: AsyncSession,
    record: WinRecord,
    commit: bool = True,
) -> WinRecord:
    """带状态条件的原子缺席弃奖留痕更新，防止并发重复作废或作废已核销记录"""
    res = await db.execute(
        update(WinRecord)
        .where(WinRecord.id == record.id, WinRecord.status == "valid")
        .values(status="forfeited")
        .execution_options(synchronize_session="fetch")
    )
    if int(res.rowcount or 0) != 1:
        raise ValueError("该中奖记录不存在或已被处理，无法重复作废")
    if commit:
        await db.commit()
        await db.refresh(record)
    else:
        await db.flush()
    return record


async def redeem_by_code(db: AsyncSession, session_id: int, code: str) -> WinRecord:
    """带状态条件的原子核销 6 位中奖防伪验证码，防止并发重复核销"""
    normalized = code.strip().upper()
    now_utc = datetime.now(timezone.utc)
    res = await db.execute(
        update(WinRecord)
        .where(
            WinRecord.session_id == session_id,
            WinRecord.redemption_code == normalized,
            WinRecord.status == "valid",
        )
        .values(status="redeemed", redeemed_at=now_utc)
        .execution_options(synchronize_session="fetch")
    )
    if int(res.rowcount or 0) != 1:
        raise ValueError("核销码无效或已被核销")
    await db.commit()
    fetched = await db.execute(
        select(WinRecord).where(
            WinRecord.session_id == session_id,
            WinRecord.redemption_code == normalized,
        )
    )
    record = fetched.scalar_one_or_none()
    if record is None:
        raise ValueError("核销码无效或已被核销")
    return record


async def list_win_details(
    db: AsyncSession,
    session_id: int,
    participant_id: Optional[int] = None,
) -> List[Tuple[WinRecord, PrizeTier, Participant]]:
    """联表查询中奖详情列表"""
    stmt = (
        select(WinRecord, PrizeTier, Participant)
        .join(PrizeTier, WinRecord.prize_tier_id == PrizeTier.id)
        .join(Participant, WinRecord.participant_id == Participant.id)
        .where(WinRecord.session_id == session_id)
        .order_by(WinRecord.id.desc())
    )
    if participant_id is not None:
        stmt = stmt.where(WinRecord.participant_id == participant_id)
    res = await db.execute(stmt)
    return list(res.all())
