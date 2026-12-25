import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.repository import raffle_repo, session_repo
from app.schema.participant_schema import ParticipantApplyRequest
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    RaffleDrawRequest,
    RedeemCodeRequest,
)
from app.service import raffle_service, roster_service


async def test_secure_draw_exclusivity_forfeit_redraw_and_redemption(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证分组筛选、密码学无放回抽奖、缺席作废自动补抽与 6 位核销码一次性核销"""
    p_ids = []
    for idx in range(1, 6):
        p, _ = await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name=f"员工{idx}",
                group_name="技术部" if idx <= 3 else "市场部",
                identifier_code=f"1380000000{idx}",
            ),
            existing_cookie_token=None,
        )
        p_ids.append(p.id)

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="一等奖",
            reward_desc="旗舰手机",
            total_quota=2,
            batch_size=2,
            allow_repeat_win=False,
            target_group="技术部",
            visual_theme="sphere_3d",
            sort_order=1,
        ),
    )

    winners = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(prize_tier_id=prize.id, count=2),
        online_participant_ids=set(),
    )
    assert len(winners) == 2
    assert len({w.participant_id for w in winners}) == 2
    assert all(w.group_name == "技术部" for w in winners)
    first_winner = winners[0]
    assert len(first_winner.redemption_code) == 6

    # NOTE: 公开视图必须剥离防伪核销码，防止大屏投屏泄密
    public_view = raffle_service.to_winner_public_view(first_winner)
    assert not hasattr(public_view, "redemption_code")
    assert public_view.display_name == first_winner.display_name

    # NOTE: 第一名中奖者现场缺席，点击作废并立刻补抽技术部剩余唯一的第 3 人
    replacement = await raffle_service.forfeit_and_redraw(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=ForfeitRedrawRequest(win_record_id=first_winner.win_record_id),
        online_participant_ids=set(),
    )
    assert replacement.participant_id not in {w.participant_id for w in winners}
    assert replacement.group_name == "技术部"

    # NOTE: 奖项进度应只计入有效与已核销人数（作废记录不占名额）
    active_session = await session_repo.get_or_create_active_session(db_session)
    prize_list = await raffle_service.list_prizes_with_progress(db_session, active_session.id)
    assert len(prize_list) == 1
    assert prize_list[0].drawn_count == 2

    # NOTE: 校验门店 6 位核销码一次有效、二次防重拒绝
    redeemed = await raffle_service.redeem_winner_code(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RedeemCodeRequest(redemption_code=replacement.redemption_code),
    )
    assert redeemed.status == "redeemed"

    with pytest.raises(ValueError, match="核销码无效或已被核销"):
        await raffle_service.redeem_winner_code(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=RedeemCodeRequest(redemption_code=replacement.redemption_code),
        )


async def test_draw_with_require_currently_online_filter(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证开启仅抽当前在线观众时严格过滤 online_participant_ids"""
    created_ids = []
    for idx in range(1, 5):
        p, _ = await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name=f"观众{idx}",
                group_name="默认分组",
                identifier_code=f"1390000000{idx}",
            ),
            existing_cookie_token=None,
        )
        created_ids.append(p.id)

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="在线惊喜奖",
            reward_desc="无线耳机",
            total_quota=2,
            batch_size=1,
            allow_repeat_win=False,
            visual_theme="lucky_wheel",
            sort_order=2,
        ),
    )

    # NOTE: 无在线人员时应拒绝开奖
    with pytest.raises(ValueError, match="可抽取候选人数为 0"):
        await raffle_service.draw_winners(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=RaffleDrawRequest(
                prize_tier_id=prize.id,
                count=1,
                require_currently_online=True,
            ),
            online_participant_ids=set(),
        )

    # NOTE: 仅指定第 2 人在线，抽奖结果必为该在线观众
    online_set = {created_ids[1]}
    winners = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(
            prize_tier_id=prize.id,
            count=2,
            require_currently_online=True,
        ),
        online_participant_ids=online_set,
    )
    assert len(winners) == 1
    assert winners[0].participant_id == created_ids[1]


async def test_forfeit_and_redraw_preserves_original_when_no_candidates(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证无可补抽候补时作废补抽优雅报错，且不丢失原中奖记录的 valid 状态"""
    p, _ = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="唯一候补",
            group_name="产品部",
            identifier_code="13700000001",
        ),
        existing_cookie_token=None,
    )

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="特等奖",
            reward_desc="笔记本电脑",
            total_quota=1,
            batch_size=1,
            allow_repeat_win=False,
            target_group="产品部",
            visual_theme="sphere_3d",
            sort_order=1,
        ),
    )

    winners = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(prize_tier_id=prize.id, count=1),
        online_participant_ids=set(),
    )
    assert len(winners) == 1
    assert winners[0].participant_id == p.id

    with pytest.raises(ValueError, match="可抽取候选人数为 0"):
        await raffle_service.forfeit_and_redraw(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=ForfeitRedrawRequest(win_record_id=winners[0].win_record_id),
            online_participant_ids=set(),
        )

    # NOTE: 补抽失败后原中奖记录应仍保持 valid，避免现场误操作导致奖项无人中奖
    original = await raffle_repo.get_win_record(db_session, winners[0].win_record_id)
    assert original is not None
    assert original.status == "valid"


async def test_create_prize_sanitizes_name_and_empty_target_group(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证创建奖项时清洗后空名称被拒绝，空分组归一化为 None"""
    with pytest.raises(ValueError, match="奖项名称不能为空"):
        await raffle_service.create_prize(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=PrizeTierCreateRequest(
                name="   ",
                reward_desc="奖品",
                total_quota=1,
            ),
        )

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="幸运奖",
            reward_desc="纪念礼盒",
            total_quota=1,
            target_group="   ",
        ),
    )
    assert prize.target_group is None


async def test_redemption_code_collision_retry_and_forfeit_atomicity(
    db_session: AsyncSession,
    test_settings: AppSettings,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """验证跨批次核销码碰撞自动重试以及缺席补抽单事务原子回滚与重试"""
    for idx in range(1, 5):
        await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name=f"测试员{idx}",
                group_name="研发部",
                identifier_code=f"1360000000{idx}",
            ),
            existing_cookie_token=None,
        )

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="原子性测试奖",
            reward_desc="奖品",
            total_quota=3,
            batch_size=1,
        ),
    )

    first_batch = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(prize_tier_id=prize.id, count=1),
        online_participant_ids=set(),
    )
    existing_code = first_batch[0].redemption_code

    # NOTE: 模拟 draw_winners 首次生成碰撞核销码，第二次生成合法新码
    real_gen = raffle_service._generate_redemption_code
    draw_calls = {"count": 0}

    def flaky_draw_code(existing_codes=None) -> str:
        draw_calls["count"] += 1
        if draw_calls["count"] == 1:
            return existing_code
        return real_gen(existing_codes)

    monkeypatch.setattr(raffle_service, "_generate_redemption_code", flaky_draw_code)
    second_batch = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(prize_tier_id=prize.id, count=1),
        online_participant_ids=set(),
    )
    assert draw_calls["count"] == 2
    assert second_batch[0].redemption_code != existing_code
    monkeypatch.setattr(raffle_service, "_generate_redemption_code", real_gen)

    # NOTE: 模拟 forfeit_and_redraw 写入补抽记录阶段发生未知异常，验证原记录完整回滚为 valid
    real_save = raffle_repo.save_win_records

    async def broken_save(db, records, commit: bool = True):
        raise RuntimeError("simulated db failure")

    monkeypatch.setattr(raffle_repo, "save_win_records", broken_save)
    with pytest.raises(RuntimeError, match="simulated db failure"):
        await raffle_service.forfeit_and_redraw(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=ForfeitRedrawRequest(win_record_id=second_batch[0].win_record_id),
            online_participant_ids=set(),
        )
    monkeypatch.setattr(raffle_repo, "save_win_records", real_save)

    still_valid = await raffle_repo.get_win_record(db_session, second_batch[0].win_record_id)
    assert still_valid is not None
    assert still_valid.status == "valid"

    # NOTE: 模拟 forfeit_and_redraw 首次生成碰撞核销码，重试后单事务同时完成原记录作废与新记录落库
    forfeit_calls = {"count": 0}

    def flaky_forfeit_code(existing_codes=None) -> str:
        forfeit_calls["count"] += 1
        if forfeit_calls["count"] == 1:
            return existing_code
        return real_gen(existing_codes)

    monkeypatch.setattr(raffle_service, "_generate_redemption_code", flaky_forfeit_code)
    replacement = await raffle_service.forfeit_and_redraw(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=ForfeitRedrawRequest(win_record_id=second_batch[0].win_record_id),
        online_participant_ids=set(),
    )
    assert forfeit_calls["count"] == 2
    assert replacement.redemption_code != existing_code

    forfeited_record = await raffle_repo.get_win_record(db_session, second_batch[0].win_record_id)
    assert forfeited_record is not None
    assert forfeited_record.status == "forfeited"

