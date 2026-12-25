from datetime import datetime, timezone
from typing import List, Optional, Set, Tuple
from sqlalchemy import func, select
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
    """标记缺席弃奖留痕，支持由调用方统一控制事务提交"""
    record.status = "forfeited"
    if commit:
        await db.commit()
        await db.refresh(record)
    else:
        await db.flush()
    return record


async def redeem_by_code(db: AsyncSession, session_id: int, code: str) -> Optional[WinRecord]:
    """校验并核销 6 位中奖防伪验证码"""
    normalized = code.strip().upper()
    res = await db.execute(
        select(WinRecord).where(
            WinRecord.session_id == session_id,
            WinRecord.redemption_code == normalized,
        )
    )
    record = res.scalar_one_or_none()
    if record is None or record.status != "valid":
        return None
    record.status = "redeemed"
    record.redeemed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(record)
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
