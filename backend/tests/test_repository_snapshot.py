import json
from pathlib import Path

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.model.entities import GameRound, Participant, PrizeTier, WinRecord
from app.repository import (
    game_repo,
    participant_repo,
    raffle_repo,
    session_repo,
    snapshot_repo,
)
from app.schema.session_schema import SessionUpdateRequest


@pytest.mark.asyncio
async def test_sqlite_wal_mode_enabled(db_session: AsyncSession) -> None:
    """验证 SQLite 异步引擎默认启用 WAL 日志模式与外键约束"""
    journal_mode = (await db_session.execute(text("PRAGMA journal_mode;"))).scalar_one()
    foreign_keys = (await db_session.execute(text("PRAGMA foreign_keys;"))).scalar_one()

    assert str(journal_mode).lower() == "wal"
    assert int(foreign_keys) == 1


@pytest.mark.asyncio
async def test_snapshot_save_and_restore_roundtrip(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证场次、参与者、奖项、已核销中奖记录与游戏回合的快照导出及修改后完整还原"""
    session_obj = await session_repo.get_or_create_active_session(db_session)
    lucky_no = await participant_repo.next_lucky_number(db_session, session_obj.id)
    participant = await participant_repo.create_participant(
        db_session,
        Participant(
            session_id=session_obj.id,
            lucky_number=lucky_no,
            display_name="张伟",
            group_name="研发部",
            identifier_code="13800138000",
            camp="red",
            source="applied",
            review_status="approved",
            session_token="tok-test-001",
            weight_bonus=2,
        ),
    )
    prize = await raffle_repo.create_prize_tier(
        db_session,
        PrizeTier(
            session_id=session_obj.id,
            name="一等奖",
            reward_desc="MacBook Pro",
            total_quota=1,
            batch_size=1,
            visual_theme="sphere_3d",
            sort_order=1,
        ),
    )
    await raffle_repo.save_win_records(
        db_session,
        [
            WinRecord(
                session_id=session_obj.id,
                prize_tier_id=prize.id,
                participant_id=participant.id,
                status="valid",
                redemption_code="AB12CD",
            )
        ],
    )
    redeemed_record = await raffle_repo.redeem_by_code(db_session, session_obj.id, "AB12CD")
    assert redeemed_record is not None
    assert redeemed_record.redeemed_at is not None
    expected_redeemed_at = redeemed_record.redeemed_at
    assert await raffle_repo.count_valid_wins_for_tier(db_session, prize.id) == 1

    archived_round = await game_repo.archive_game_round(
        db_session,
        session_id=session_obj.id,
        game_type="tug_of_war",
        summary={"winner": "red", "red_score": 120, "blue_score": 98},
    )

    snapshot_file = await snapshot_repo.save_snapshot(
        db_session,
        test_settings.snapshot_dir,
        reason="after_first_draw",
    )
    assert snapshot_file.exists()
    assert not snapshot_file.with_suffix(".json.tmp").exists()
    assert snapshot_file.name in snapshot_repo.list_snapshots(test_settings.snapshot_dir)

    # 修改场次标题并新增额外参与者，模拟快照后发生误操作或异常状态
    await session_repo.update_active_session(
        db_session,
        session_obj,
        SessionUpdateRequest(
            title="被误改的场次标题",
            scene_preset="store_promo",
            join_mode="manual_review",
            expected_capacity=50,
            allow_join=False,
        ),
    )
    await participant_repo.create_participant(
        db_session,
        Participant(
            session_id=session_obj.id,
            lucky_number="NO.0002",
            display_name="临时人员",
            group_name="测试组",
            camp="blue",
            review_status="pending",
            session_token="tok-test-002",
        ),
    )
    assert len(await participant_repo.list_participants(db_session, session_obj.id)) == 2

    # 执行快照还原，校验全量数据（含核销时间与游戏回合）精确回到快照时刻
    await snapshot_repo.restore_from_snapshot(db_session, snapshot_file)

    restored_session = await session_repo.get_or_create_active_session(db_session)
    restored_participants = await participant_repo.list_participants(db_session, restored_session.id)
    restored_prizes = await raffle_repo.list_prize_tiers(db_session, restored_session.id)
    restored_wins = await raffle_repo.list_win_details(db_session, restored_session.id)
    restored_rounds = list((await db_session.execute(select(GameRound))).scalars().all())

    assert restored_session.title == "2026 盛典局域网互动抽奖"
    assert restored_session.allow_join is True
    assert len(restored_participants) == 1
    assert restored_participants[0].display_name == "张伟"
    assert restored_participants[0].weight_bonus == 2
    assert len(restored_prizes) == 1
    assert restored_prizes[0].name == "一等奖"
    assert len(restored_wins) == 1
    assert restored_wins[0][0].redemption_code == "AB12CD"
    assert restored_wins[0][0].status == "redeemed"
    assert restored_wins[0][0].redeemed_at == expected_redeemed_at
    assert len(restored_rounds) == 1
    assert restored_rounds[0].id == archived_round.id
    assert restored_rounds[0].game_type == "tug_of_war"
    assert json.loads(restored_rounds[0].summary_json) == {
        "winner": "red",
        "red_score": 120,
        "blue_score": 98,
    }


@pytest.mark.asyncio
async def test_restore_from_invalid_snapshot_preserves_existing_data(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证缺少必需顶层键的非法快照在清空数据库前被拦截，原有数据完好无损"""
    session_obj = await session_repo.get_or_create_active_session(db_session)
    await participant_repo.create_participant(
        db_session,
        Participant(
            session_id=session_obj.id,
            lucky_number="NO.0001",
            display_name="李明",
            group_name="产品部",
            camp="blue",
            review_status="approved",
            session_token="tok-keep-001",
        ),
    )

    test_settings.snapshot_dir.mkdir(parents=True, exist_ok=True)
    invalid_snapshot: Path = test_settings.snapshot_dir / "snapshot_invalid.json"
    invalid_snapshot.write_text("{}", encoding="utf-8")

    with pytest.raises(ValueError, match="Invalid snapshot structure"):
        await snapshot_repo.restore_from_snapshot(db_session, invalid_snapshot)

    remaining_participants = await participant_repo.list_participants(db_session, session_obj.id)
    assert len(remaining_participants) == 1
    assert remaining_participants[0].display_name == "李明"
