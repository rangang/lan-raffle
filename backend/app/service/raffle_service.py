import asyncio
import secrets
from typing import List, Optional, Set, Tuple

from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.core.sensitive_filter import mask_identifier, sanitize_plain_text
from app.model.entities import Participant, PrizeTier, WinRecord
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    PrizeTierUpdateRequest,
    PrizeTierView,
    RaffleDrawRequest,
    RedeemCodeRequest,
    WinnerAdminView,
    WinnerPublicView,
)
from app.service import auth_service

# NOTE: 去除易混淆字符 0/O/1/I，便于门店店员与中奖观众肉眼快速核对 6 位防伪码
_REDEMPTION_ALPHABET: str = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
_CRYPTO_RNG = secrets.SystemRandom()
_MAX_REDEMPTION_CODE_RETRIES: int = 5
# NOTE: 单进程异步互斥锁，串行化开奖、缺席补抽与核销，防止导播双击或并发请求导致超抽/重复核销
_RAFFLE_OP_LOCK = asyncio.Lock()
logger = get_logger(__name__)


def _generate_redemption_code(existing_codes: Optional[Set[str]] = None) -> str:
    """
    生成 6 位密码学随机核销码，并通过已用集合保障同批次不重复
    """
    while True:
        code = "".join(_CRYPTO_RNG.choice(_REDEMPTION_ALPHABET) for _ in range(6))
        if existing_codes is None or code not in existing_codes:
            if existing_codes is not None:
                existing_codes.add(code)
            return code


def _crypto_weighted_sample_without_replacement(
    candidates: List[Participant],
    draw_count: int,
) -> List[Participant]:
    """
    结合 secrets.SystemRandom 与 Fisher-Yates 洗牌思想执行密码学安全无放回加权抽取
    """
    pool: List[Participant] = list(candidates)
    # NOTE: 先对候选列表执行完整密码学 Fisher-Yates 洗牌消除入池先后顺序偏置
    for idx in range(len(pool) - 1, 0, -1):
        swap_idx = _CRYPTO_RNG.randrange(idx + 1)
        pool[idx], pool[swap_idx] = pool[swap_idx], pool[idx]

    selected: List[Participant] = []
    remaining = pool
    for _ in range(draw_count):
        # NOTE: 支持 0.1~20.0 浮点权重抽样，使用密码学随机浮点阈值避免整型截断误差
        total_weight = sum(max(0.1, float(item.weight_bonus)) for item in remaining)
        threshold = _CRYPTO_RNG.uniform(0.0, total_weight)
        cumulative = 0.0
        chosen_index = len(remaining) - 1
        for i, candidate in enumerate(remaining):
            cumulative += max(0.1, float(candidate.weight_bonus))
            if threshold < cumulative:
                chosen_index = i
                break
        selected.append(remaining[chosen_index])
        remaining.pop(chosen_index)
    return selected


def _validate_prize_image_url(raw_url: Optional[str]) -> Optional[str]:
    """校验奖品配图路径：非空时仅允许 /media/ 下的本地离线资源，拦截外链与路径穿越"""
    if raw_url is None:
        return None
    cleaned = sanitize_plain_text(raw_url)
    if not cleaned:
        return None
    if not cleaned.startswith("/media/") or ".." in cleaned or "\\" in cleaned:
        raise ValueError("奖品图片路径非法，仅允许以 /media/ 开头且不含 .. 的本地资源")
    return cleaned


async def _filter_eligible_candidates(
    db: AsyncSession,
    session_id: int,
    prize: PrizeTier,
    require_currently_online: bool,
    online_participant_ids: Set[int],
    candidate_participant_ids: Optional[List[int]] = None,
) -> List[Participant]:
    """
    根据审核状态、排他规则、目标分组、在线集合与白名单筛选合法候选人
    """
    approved_pool = await participant_repo.list_participants(
        db, session_id=session_id, status_filter="approved"
    )
    excluded_ids = await raffle_repo.get_excluded_winner_participant_ids(
        db,
        session_id=session_id,
        prize_tier_id=prize.id,
        allow_repeat_win=prize.allow_repeat_win,
    )
    candidate_whitelist = (
        set(candidate_participant_ids)
        if candidate_participant_ids is not None
        else None
    )

    eligible: List[Participant] = []
    for person in approved_pool:
        if person.id in excluded_ids:
            continue
        if prize.target_group and person.group_name != prize.target_group:
            continue
        if require_currently_online and person.id not in online_participant_ids:
            continue
        if candidate_whitelist is not None and person.id not in candidate_whitelist:
            continue
        eligible.append(person)
    return eligible


def to_winner_admin_view(record: WinRecord, prize: PrizeTier, person: Participant) -> WinnerAdminView:
    """构建控制台完整中奖视图"""
    return WinnerAdminView(
        win_record_id=record.id,
        prize_tier_id=prize.id,
        prize_name=prize.name,
        reward_desc=prize.reward_desc,
        prize_image_url=prize.image_url,
        participant_id=person.id,
        lucky_number=person.lucky_number,
        display_name=person.display_name,
        group_name=person.group_name,
        masked_identifier=mask_identifier(person.identifier_code),
        avatar_url=person.avatar_url,
        status=record.status,
        redemption_code=record.redemption_code,
    )


def to_winner_public_view(admin_view: WinnerAdminView) -> WinnerPublicView:
    """剥离核销码生成大屏安全公开视图"""
    data = admin_view.model_dump(exclude={"redemption_code"})
    return WinnerPublicView(**data)


async def create_prize(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: PrizeTierCreateRequest,
) -> PrizeTierView:
    """创建新奖项并触发快照备份"""
    auth_service.verify_host_admin(client_host, admin_token, settings)
    clean_name = sanitize_plain_text(payload.name)
    if not clean_name:
        raise ValueError("奖项名称不能为空")
    clean_target_group = (
        sanitize_plain_text(payload.target_group) if payload.target_group else ""
    ) or None
    clean_image_url = (
        sanitize_plain_text(payload.image_url) if payload.image_url else ""
    ) or None

    active_session = await session_repo.get_or_create_active_session(db)
    entity = await raffle_repo.create_prize_tier(
        db,
        PrizeTier(
            session_id=active_session.id,
            name=clean_name,
            reward_desc=sanitize_plain_text(payload.reward_desc),
            total_quota=payload.total_quota,
            batch_size=min(payload.batch_size, payload.total_quota),
            allow_repeat_win=payload.allow_repeat_win,
            target_group=clean_target_group,
            visual_theme=payload.visual_theme,
            image_url=clean_image_url,
            sort_order=payload.sort_order,
        ),
    )
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="create_prize")
    return PrizeTierView(
        id=entity.id,
        name=entity.name,
        reward_desc=entity.reward_desc,
        total_quota=entity.total_quota,
        drawn_count=0,
        batch_size=entity.batch_size,
        allow_repeat_win=entity.allow_repeat_win,
        target_group=entity.target_group,
        visual_theme=entity.visual_theme,  # type: ignore[arg-type]
        image_url=entity.image_url,
        sort_order=entity.sort_order,
    )


async def update_prize(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    prize_id: int,
    payload: PrizeTierUpdateRequest,
) -> PrizeTierView:
    """
    更新指定奖项配置（互斥锁保护下校验已抽人数、单批上限与本地图片路径，更新后自动落盘快照）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        prize = await raffle_repo.get_prize_tier(db, prize_id)
        if prize is None or prize.session_id != active_session.id:
            raise FileNotFoundError("所选奖项不存在")

        drawn_count = await raffle_repo.count_valid_wins_for_tier(db, prize.id)
        provided_fields = payload.model_fields_set

        new_name = prize.name
        if "name" in provided_fields and payload.name is not None:
            cleaned_name = sanitize_plain_text(payload.name)
            if not cleaned_name:
                raise ValueError("奖项名称不能为空")
            new_name = cleaned_name

        new_reward_desc = prize.reward_desc
        if "reward_desc" in provided_fields and payload.reward_desc is not None:
            new_reward_desc = sanitize_plain_text(payload.reward_desc)

        new_total_quota = (
            payload.total_quota
            if "total_quota" in provided_fields and payload.total_quota is not None
            else prize.total_quota
        )
        new_batch_size = (
            payload.batch_size
            if "batch_size" in provided_fields and payload.batch_size is not None
            else prize.batch_size
        )

        if new_total_quota < drawn_count:
            raise ValueError(f"奖项总名额不能小于已抽人数（当前已抽 {drawn_count} 人）")
        if new_batch_size > new_total_quota:
            raise ValueError("单次抽取人数不能大于奖项总名额")

        new_image_url = prize.image_url
        if "image_url" in provided_fields:
            new_image_url = _validate_prize_image_url(payload.image_url)

        new_target_group = prize.target_group
        if "target_group" in provided_fields:
            new_target_group = (
                sanitize_plain_text(payload.target_group) if payload.target_group else ""
            ) or None

        prize.name = new_name
        prize.reward_desc = new_reward_desc
        prize.total_quota = new_total_quota
        prize.batch_size = new_batch_size
        if "allow_repeat_win" in provided_fields and payload.allow_repeat_win is not None:
            prize.allow_repeat_win = payload.allow_repeat_win
        prize.target_group = new_target_group
        if "visual_theme" in provided_fields and payload.visual_theme is not None:
            prize.visual_theme = payload.visual_theme
        prize.image_url = new_image_url
        if "sort_order" in provided_fields and payload.sort_order is not None:
            prize.sort_order = payload.sort_order

        updated = await raffle_repo.update_prize_tier(db, prize)
        await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason=f"update_prize_{prize_id}")
        logger.info("Prize tier updated: prize_id=%s", prize_id)
        return PrizeTierView(
            id=updated.id,
            name=updated.name,
            reward_desc=updated.reward_desc,
            total_quota=updated.total_quota,
            drawn_count=drawn_count,
            batch_size=updated.batch_size,
            allow_repeat_win=updated.allow_repeat_win,
            target_group=updated.target_group,
            visual_theme=updated.visual_theme,  # type: ignore[arg-type]
            image_url=updated.image_url,
            sort_order=updated.sort_order,
        )


async def delete_prize(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    prize_id: int,
) -> None:
    """
    删除尚未产生任何中奖记录的奖项（互斥锁保护下防并发开奖竞争）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        prize = await raffle_repo.get_prize_tier(db, prize_id)
        if prize is None or prize.session_id != active_session.id:
            raise FileNotFoundError("所选奖项不存在")

        # NOTE: 只要存在任何关联中奖记录（含有效、已核销或已作废）均禁止直接删除，防止审计链断裂与外键冲突
        win_count = await raffle_repo.count_all_wins_for_tier(db, prize.id)
        if win_count > 0:
            raise ValueError("该奖项已产生中奖记录，不可直接删除")

        await raffle_repo.delete_prize_tier(db, prize)
        await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason=f"delete_prize_{prize_id}")
        logger.info("Prize tier deleted: prize_id=%s", prize_id)


async def reset_prize_wins(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    prize_id: int,
) -> int:
    """
    清空指定奖项的全部中奖记录并释放全部名额（清空前自动备份快照，支持随时回滚）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        prize = await raffle_repo.get_prize_tier(db, prize_id)
        if prize is None or prize.session_id != active_session.id:
            raise FileNotFoundError("所选奖项不存在")

        existing_count = await raffle_repo.count_all_wins_for_tier(db, prize.id)
        if existing_count == 0:
            return 0

        # NOTE: 高危清空操作前先落盘一份备份快照，避免误点后无法找回中奖记录
        await snapshot_repo.save_snapshot(
            db, settings.snapshot_dir, reason=f"before_reset_prize_{prize_id}"
        )
        cleared_count = await raffle_repo.delete_wins_for_tier(db, active_session.id, prize.id)
        await snapshot_repo.save_snapshot(
            db, settings.snapshot_dir, reason=f"reset_prize_{prize_id}"
        )
        logger.info(
            "Prize wins reset: prize_id=%s cleared_count=%s",
            prize_id,
            cleared_count,
        )
        return cleared_count


async def reset_all_session_wins(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
) -> int:
    """
    一键清空当前场次所有奖项的中奖记录并释放全部名额，保留名单与奖项配置
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        existing_details = await raffle_repo.list_win_details(db, active_session.id)
        if not existing_details:
            return 0

        # NOTE: 清空全场中奖记录前先自动备份一份快照，保障现场容灾可逆
        await snapshot_repo.save_snapshot(
            db, settings.snapshot_dir, reason="before_reset_raffle"
        )
        cleared_count = await raffle_repo.delete_all_wins_for_session(db, active_session.id)
        await snapshot_repo.save_snapshot(
            db, settings.snapshot_dir, reason="reset_raffle"
        )
        logger.info(
            "Session raffle wins reset: session_id=%s cleared_count=%s",
            active_session.id,
            cleared_count,
        )
        return cleared_count


async def list_prizes_with_progress(db: AsyncSession, session_id: int) -> List[PrizeTierView]:
    """获取奖项列表及当前有效已抽人数"""
    tiers = await raffle_repo.list_prize_tiers(db, session_id)
    views: List[PrizeTierView] = []
    for item in tiers:
        drawn = await raffle_repo.count_valid_wins_for_tier(db, item.id)
        views.append(
            PrizeTierView(
                id=item.id,
                name=item.name,
                reward_desc=item.reward_desc,
                total_quota=item.total_quota,
                drawn_count=drawn,
                batch_size=item.batch_size,
                allow_repeat_win=item.allow_repeat_win,
                target_group=item.target_group,
                visual_theme=item.visual_theme,  # type: ignore[arg-type]
                image_url=item.image_url,
                sort_order=item.sort_order,
            )
        )
    return views


async def draw_winners(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RaffleDrawRequest,
    online_participant_ids: Set[int],
) -> List[WinnerAdminView]:
    """
    执行服务端权威密码学安全开奖，并自动落盘容灾快照
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        prize = await raffle_repo.get_prize_tier(db, payload.prize_tier_id)
        if prize is None or prize.session_id != active_session.id:
            raise ValueError("所选奖项不存在")

        current_valid = await raffle_repo.count_valid_wins_for_tier(db, prize.id)
        remaining_quota = prize.total_quota - current_valid
        if remaining_quota <= 0:
            raise ValueError(f"奖项【{prize.name}】名额已全部抽完")

        requested_count = payload.count if payload.count is not None else prize.batch_size
        actual_draw_count = min(requested_count, remaining_quota)

        eligible = await _filter_eligible_candidates(
            db=db,
            session_id=active_session.id,
            prize=prize,
            require_currently_online=payload.require_currently_online,
            online_participant_ids=online_participant_ids,
            candidate_participant_ids=payload.candidate_participant_ids,
        )
        if not eligible:
            raise ValueError("当前符合条件的可抽取候选人数为 0")

        actual_draw_count = min(actual_draw_count, len(eligible))
        chosen_people = _crypto_weighted_sample_without_replacement(eligible, actual_draw_count)

        # NOTE: 提前提取纯标量 ID，避免 IntegrityError 回滚使 ORM 实例过期后触发异步懒加载异常
        session_id: int = active_session.id
        prize_id: int = prize.id
        chosen_ids: List[int] = [person.id for person in chosen_people]
        had_rollback = False

        # NOTE: 落库时捕获跨批次核销码唯一索引碰撞，自动回滚并重新生成防伪码重试
        saved_records: List[WinRecord] = []
        for attempt in range(_MAX_REDEMPTION_CODE_RETRIES):
            batch_codes: Set[str] = set()
            new_records = [
                WinRecord(
                    session_id=session_id,
                    prize_tier_id=prize_id,
                    participant_id=participant_id,
                    status="valid",
                    redemption_code=_generate_redemption_code(batch_codes),
                )
                for participant_id in chosen_ids
            ]
            try:
                saved_records = await raffle_repo.save_win_records(db, new_records, commit=True)
                break
            except IntegrityError:
                await db.rollback()
                had_rollback = True
                if attempt == _MAX_REDEMPTION_CODE_RETRIES - 1:
                    raise RuntimeError("核销码生成多次碰撞，请重试开奖")

        if had_rollback:
            await db.refresh(prize)
            for person in chosen_people:
                await db.refresh(person)

        await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason=f"draw_prize_{prize_id}")
        logger.info("Raffle draw completed: prize_tier_id=%s count=%s", prize_id, len(saved_records))

        person_map = {p.id: p for p in chosen_people}
        return [
            to_winner_admin_view(rec, prize, person_map[rec.participant_id])
            for rec in saved_records
        ]


async def forfeit_and_redraw_with_origin(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: ForfeitRedrawRequest,
    online_participant_ids: Set[int],
) -> Tuple[WinnerAdminView, int]:
    """
    现场中奖者缺席时在单事务内原子作废原记录（留痕可查）并自动补抽 1 人，
    同时返回原被弃权中奖者的 participant_id 供路由层推送实时弃权通知
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        record = await raffle_repo.get_win_record(db, payload.win_record_id)
        if record is None or record.session_id != active_session.id or record.status != "valid":
            raise ValueError("该中奖记录不存在或无法作废")

        prize = await raffle_repo.get_prize_tier(db, record.prize_tier_id)
        if prize is None or prize.session_id != active_session.id:
            raise ValueError("所选奖项不存在")

        # NOTE: 作废前先校验候补池非空，避免无可补抽人员时误将原有效记录标为作废而丢失原状态
        eligible = await _filter_eligible_candidates(
            db=db,
            session_id=active_session.id,
            prize=prize,
            require_currently_online=payload.require_currently_online,
            online_participant_ids=online_participant_ids,
        )
        if not eligible:
            raise ValueError("当前符合条件的可抽取候选人数为 0")

        replacement_person = _crypto_weighted_sample_without_replacement(eligible, 1)[0]
        # NOTE: 提前提取纯标量 ID，避免 IntegrityError 回滚使 ORM 实例过期后触发异步懒加载异常
        session_id: int = active_session.id
        prize_id: int = prize.id
        forfeited_record_id: int = record.id
        original_participant_id: int = record.participant_id
        replacement_participant_id: int = replacement_person.id
        saved_replacement: Optional[WinRecord] = None
        had_rollback = False

        for attempt in range(_MAX_REDEMPTION_CODE_RETRIES):
            new_record = WinRecord(
                session_id=session_id,
                prize_tier_id=prize_id,
                participant_id=replacement_participant_id,
                status="valid",
                redemption_code=_generate_redemption_code(),
            )
            try:
                # NOTE: 同一事务内先作废原记录再写入补抽记录，任一步失败整体回滚消除半提交脏状态
                await raffle_repo.mark_win_forfeited(db, record, commit=False)
                await raffle_repo.save_win_records(db, [new_record], commit=False)
                await db.commit()
                await db.refresh(new_record)
                saved_replacement = new_record
                break
            except IntegrityError:
                await db.rollback()
                had_rollback = True
                refreshed = await raffle_repo.get_win_record(db, forfeited_record_id)
                if refreshed is None:
                    raise ValueError("该中奖记录不存在或无法作废")
                record = refreshed
                if attempt == _MAX_REDEMPTION_CODE_RETRIES - 1:
                    raise RuntimeError("补抽核销码生成多次碰撞，请重试")
            except Exception:
                await db.rollback()
                raise

        assert saved_replacement is not None
        if had_rollback:
            await db.refresh(prize)
            await db.refresh(replacement_person)

        await snapshot_repo.save_snapshot(
            db, settings.snapshot_dir, reason=f"forfeit_redraw_{prize_id}"
        )
        logger.info(
            "Win record forfeited and redrawn: forfeited_win_record_id=%s new_win_record_id=%s prize_tier_id=%s",
            forfeited_record_id,
            saved_replacement.id,
            prize_id,
        )
        return (
            to_winner_admin_view(saved_replacement, prize, replacement_person),
            original_participant_id,
        )


async def forfeit_and_redraw(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: ForfeitRedrawRequest,
    online_participant_ids: Set[int],
) -> WinnerAdminView:
    """
    现场中奖者缺席时在单事务内原子作废原记录（留痕可查）并自动补抽 1 人
    """
    replacement, _ = await forfeit_and_redraw_with_origin(
        db=db,
        settings=settings,
        client_host=client_host,
        admin_token=admin_token,
        payload=payload,
        online_participant_ids=online_participant_ids,
    )
    return replacement


async def redeem_winner_code(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RedeemCodeRequest,
) -> WinnerAdminView:
    """
    验证并核销中奖者手机上的 6 位动态防伪核销码
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    async with _RAFFLE_OP_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        record = await raffle_repo.redeem_by_code(db, active_session.id, payload.redemption_code)

        details = await raffle_repo.list_win_details(db, active_session.id, record.participant_id)
        for rec, prize, person in details:
            if rec.id == record.id:
                await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="redeem_ticket")
                logger.info(
                    "Win record redeemed: win_record_id=%s prize_tier_id=%s",
                    rec.id,
                    prize.id,
                )
                return to_winner_admin_view(rec, prize, person)
        raise ValueError("核销记录关联详情缺失")
