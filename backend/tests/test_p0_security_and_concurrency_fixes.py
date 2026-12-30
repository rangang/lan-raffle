import asyncio
import io
from pathlib import Path
import time
from typing import List

from fastapi.testclient import TestClient
import openpyxl
from pydantic import ValidationError
import pytest
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.websockets import WebSocketDisconnect

from app.core.config import AppSettings
from app.main import _asymmetric_tick_loop, create_app
from app.model.base import Base, create_session_factory, create_wal_async_engine
from app.model.entities import GameRound, Participant
from app.repository import participant_repo, raffle_repo, session_repo
from app.schema.game_schema import GameDirectorCommand, MajorityTopicPayload, MosaicPuzzlePayload
from app.schema.participant_schema import ParticipantApplyRequest
from app.schema.raffle_schema import PrizeTierCreateRequest, RaffleDrawRequest, RedeemCodeRequest
from app.schema.session_schema import CustomBrandingConfig
from app.service import raffle_service, roster_service
from app.service.game_engine_service import InMemoryGameEngine


def _build_settings(tmp_path: Path, name: str = "p0.db") -> AppSettings:
    """构建隔离测试配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / name,
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="p0-admin-secret-2026",
    )


def _bootstrap_admin(client: TestClient, token: str = "p0-admin-secret-2026") -> None:
    """导播控制台握手换取 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"X-Bootstrap-Token": token},
    )
    assert resp.status_code == 200


@pytest.mark.asyncio
async def test_concurrent_draw_and_redeem_prevent_oversell_and_double_redeem(
    tmp_path: Path,
) -> None:
    """并发开奖不得超抽，并发核销同一防伪码仅允许成功一次，重复作废抛出业务异常"""
    settings = _build_settings(tmp_path, "concurrent_raffle.db")
    engine = create_wal_async_engine(settings.db_path)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = create_session_factory(engine)

    try:
        async with session_factory() as db:
            for i in range(6):
                await roster_service.apply_to_pool(
                    db=db,
                    payload=ParticipantApplyRequest(
                        display_name=f"并发选手{i}",
                        group_name="测试组",
                        identifier_code=f"1380000{i:04d}",
                    ),
                    existing_cookie_token=None,
                )
            prize = await raffle_service.create_prize(
                db=db,
                settings=settings,
                client_host="127.0.0.1",
                admin_token=settings.host_admin_token,
                payload=PrizeTierCreateRequest(
                    name="限量特等奖",
                    reward_desc="仅此 1 份",
                    total_quota=1,
                    batch_size=1,
                ),
            )

        async def _attempt_draw() -> List[raffle_service.WinnerAdminView]:
            async with session_factory() as task_db:
                return await raffle_service.draw_winners(
                    db=task_db,
                    settings=settings,
                    client_host="127.0.0.1",
                    admin_token=settings.host_admin_token,
                    payload=RaffleDrawRequest(prize_tier_id=prize.id, count=1),
                    online_participant_ids=set(),
                )

        draw_results = await asyncio.gather(
            *(_attempt_draw() for _ in range(5)),
            return_exceptions=True,
        )
        draw_successes = [r for r in draw_results if not isinstance(r, Exception)]
        draw_errors = [r for r in draw_results if isinstance(r, ValueError)]
        assert len(draw_successes) == 1
        assert len(draw_errors) == 4
        win_view = draw_successes[0][0]

        # 并发核销同一核销码仅允许成功 1 次
        async def _attempt_redeem() -> raffle_service.WinnerAdminView:
            async with session_factory() as task_db:
                return await raffle_service.redeem_winner_code(
                    db=task_db,
                    settings=settings,
                    client_host="127.0.0.1",
                    admin_token=settings.host_admin_token,
                    payload=RedeemCodeRequest(redemption_code=win_view.redemption_code),
                )

        redeem_results = await asyncio.gather(
            *(_attempt_redeem() for _ in range(5)),
            return_exceptions=True,
        )
        redeem_successes = [r for r in redeem_results if not isinstance(r, Exception)]
        redeem_errors = [r for r in redeem_results if isinstance(r, ValueError)]
        assert len(redeem_successes) == 1
        assert len(redeem_errors) == 4

        # 对已核销记录调用原子弃权必须抛出业务异常
        async with session_factory() as db:
            rec = await raffle_repo.get_win_record(db, win_view.win_record_id)
            assert rec is not None
            with pytest.raises(ValueError, match="无法重复作废"):
                await raffle_repo.mark_win_forfeited(db, rec, commit=True)
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_concurrent_apply_blocks_duplicate_identifier_and_lucky_number_uses_max(
    tmp_path: Path,
) -> None:
    """并发相同小票号报名仅 1 次成功，且删除记录后幸运编号基于最大序号 + 1 不撞号"""
    settings = _build_settings(tmp_path, "concurrent_roster.db")
    engine = create_wal_async_engine(settings.db_path)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = create_session_factory(engine)

    try:
        async def _attempt_apply(idx: int) -> Participant:
            async with session_factory() as task_db:
                person, _ = await roster_service.apply_to_pool(
                    db=task_db,
                    payload=ParticipantApplyRequest(
                        display_name=f"同小票顾客{idx}",
                        group_name="门店A",
                        identifier_code="RECEIPT-998877",
                    ),
                    existing_cookie_token=None,
                )
                return person

        results = await asyncio.gather(
            *(_attempt_apply(i) for i in range(5)),
            return_exceptions=True,
        )
        successes = [r for r in results if not isinstance(r, Exception)]
        errors = [r for r in results if isinstance(r, ValueError)]
        assert len(successes) == 1
        assert len(errors) == 4

        # 再插入一条 NO.0002，删除 NO.0001，下一次生成应为 NO.0003 而非撞号 NO.0002
        async with session_factory() as db:
            session_obj = await session_repo.get_or_create_active_session(db)
            p2, _ = await roster_service.apply_to_pool(
                db=db,
                payload=ParticipantApplyRequest(
                    display_name="二号顾客",
                    group_name="门店A",
                    identifier_code="RECEIPT-222222",
                ),
                existing_cookie_token=None,
            )
            assert p2.lucky_number == "NO.0002"

            await db.execute(
                delete(Participant).where(
                    Participant.session_id == session_obj.id,
                    Participant.lucky_number == "NO.0001",
                )
            )
            await db.commit()

            next_no = await participant_repo.next_lucky_number(db, session_obj.id)
            assert next_no == "NO.0003"
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_asymmetric_tick_loop_does_not_block_stage_on_slow_mobile_broadcast() -> None:
    """手机端 1Hz 广播缓慢时不得阻塞 15Hz 大屏广播，且不得堆积多个并发手机广播任务"""
    stage_frames = 0
    mobile_started = 0
    mobile_in_flight = 0
    max_mobile_in_flight = 0

    class _FakeHub:
        async def broadcast_to_stage(self, _payload: dict) -> None:
            nonlocal stage_frames
            stage_frames += 1

        async def broadcast_compact_to_participants(self, _payload: dict) -> None:
            nonlocal mobile_started, mobile_in_flight, max_mobile_in_flight
            mobile_started += 1
            mobile_in_flight += 1
            max_mobile_in_flight = max(max_mobile_in_flight, mobile_in_flight)
            try:
                await asyncio.sleep(0.4)
            finally:
                mobile_in_flight -= 1

    engine = InMemoryGameEngine()
    engine.active_game = "tug_of_war"
    engine.phase = "running"

    loop_task = asyncio.create_task(_asymmetric_tick_loop(_FakeHub(), engine))  # type: ignore[arg-type]
    try:
        # 约 1.25 秒，足够触发至少 1 次 1Hz 手机广播和 16+ 次大屏广播
        await asyncio.sleep(1.25)
    finally:
        loop_task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await loop_task

    assert stage_frames >= 15
    assert mobile_started >= 1
    assert max_mobile_in_flight == 1


@pytest.mark.asyncio
async def test_game_engine_round_id_phase_guards_ties_timeout_and_state_cleanup(
    tmp_path: Path,
) -> None:
    """验证 round_id 递增、阶段守卫幂等、拔河/多数派平局、马赛克超时拒分与状态清理"""
    settings = _build_settings(tmp_path, "game_engine_p0.db")
    db_engine = create_wal_async_engine(settings.db_path)
    async with db_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    session_factory = create_session_factory(db_engine)

    try:
        game = InMemoryGameEngine()
        assert game.build_compact_mobile_frame()["rid"] == 0

        async with session_factory() as db:
            p1, _ = await roster_service.apply_to_pool(
                db,
                ParticipantApplyRequest(display_name="红甲", group_name="A", identifier_code="101"),
                None,
            )
            p2, _ = await roster_service.apply_to_pool(
                db,
                ParticipantApplyRequest(display_name="蓝乙", group_name="B", identifier_code="102"),
                None,
            )
            p3, _ = await roster_service.apply_to_pool(
                db,
                ParticipantApplyRequest(display_name="红丙", group_name="A", identifier_code="103"),
                None,
            )

            # 1. 拔河平局不加 2x 权重 + 重复 tug_finish 幂等不重复归档
            await game.execute_director_command(
                db, settings, "127.0.0.1", settings.host_admin_token, GameDirectorCommand(action="tug_start")
            )
            rid_after_tug = game.build_compact_mobile_frame()["rid"]
            assert rid_after_tug == 1
            assert game.handle_tug_batch(p1.id, 10) is True
            assert game.handle_tug_batch(p2.id, 10) is True

            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="tug_finish", double_winner_camp_weight=True),
            )
            # 第二次调用 tug_finish 应被阶段守卫幂等忽略
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="tug_finish", double_winner_camp_weight=True),
            )

            await db.refresh(p1)
            await db.refresh(p2)
            assert p1.weight_bonus == 1
            assert p2.weight_bonus == 1

            tug_rounds = (
                await db.execute(select(GameRound).where(GameRound.game_type == "tug_of_war"))
            ).scalars().all()
            assert len(tug_rounds) == 1

            # 2. 多数派最高票并列（p1 投 0、p2 投 1、无人投 2 -> 两人均获胜且无显眼包）
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(
                    action="majority_push_topic",
                    majority_topic=MajorityTopicPayload(prompt="甜还是咸？", options=["甜", "咸", "辣"]),
                ),
            )
            rid_after_maj = game.build_compact_mobile_frame()["rid"]
            assert rid_after_maj > rid_after_tug

            assert game.handle_majority_vote(p1.id, 0) is True
            assert game.handle_majority_vote(p2.id, 1) is True
            maj_state = await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="majority_reveal"),
            )
            score_map = {e.participant_id: e.score for e in maj_state.majority_top5}
            assert score_map == {p1.id: 1, p2.id: 1}
            assert maj_state.majority_outlier_name is None
            assert maj_state.majority_outlier_option is None

            # 3. 切换游戏后历史多数派积分必须清理，防止状态泄漏
            switched = await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="switch_game", game_type="mosaic_reveal"),
            )
            assert switched.majority_top5 == []
            assert game.build_compact_mobile_frame()["rid"] > rid_after_maj

            # 4. 马赛克超时作答拒绝计分 + 重复 mosaic_reveal_answer 幂等不重复归档
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(
                    action="mosaic_start",
                    mosaic_puzzle=MosaicPuzzlePayload(
                        prompt="猜图",
                        puzzle_key="coffee",
                        options=["咖啡", "茶"],
                        correct_index=0,
                        duration_sec=5,
                    ),
                ),
            )
            # 模拟已超时
            game._mosaic_started_at = time.monotonic() - 10.0
            assert game.handle_mosaic_guess(p3.id, 0) is None

            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="mosaic_reveal_answer"),
            )
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="mosaic_reveal_answer"),
            )
            mosaic_rounds = (
                await db.execute(select(GameRound).where(GameRound.game_type == "mosaic_reveal"))
            ).scalars().all()
            assert len(mosaic_rounds) == 1

            # 5. cash_finish 重复调用幂等不重复归档
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="cash_start"),
            )
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="cash_finish", qualify_top_n=2),
            )
            await game.execute_director_command(
                db,
                settings,
                "127.0.0.1",
                settings.host_admin_token,
                GameDirectorCommand(action="cash_finish", qualify_top_n=2),
            )
            cash_rounds = (
                await db.execute(select(GameRound).where(GameRound.game_type == "cash_rush"))
            ).scalars().all()
            assert len(cash_rounds) == 1
    finally:
        await db_engine.dispose()


def test_ws_rate_limit_rejected_user_single_conn_and_reapply_tickets(tmp_path: Path) -> None:
    """验证 WS 限流、驳回用户 4403 拒连、同用户单连接顶号、重提 apply 返回真实 tickets、导入刷新缓存与会话广播"""
    settings = _build_settings(tmp_path, "ws_p0.db")
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin:
        _bootstrap_admin(admin, settings.host_admin_token)

        # 1. 设为人工审核模式，测试被驳回用户连接 /ws/participant 返回 4403
        upd = admin.patch(
            "/api/v1/admin/session",
            json={
                "title": "P0 回归测试场",
                "scene_preset": "annual_party",
                "join_mode": "manual_review",
                "expected_capacity": 100,
                "allow_join": True,
            },
        )
        assert upd.status_code == 200

        rejected_client = TestClient(app)
        rej_apply = rejected_client.post(
            "/api/v1/participant/apply",
            json={"display_name": "待驳回用户", "group_name": "访客", "identifier_code": "R001"},
        )
        assert rej_apply.status_code == 200
        rej_pid = rej_apply.json()["participant"]["id"]

        rev = admin.post(
            "/api/v1/admin/roster/review",
            json={"participant_ids": [rej_pid], "approve": False},
        )
        assert rev.status_code == 200

        with pytest.raises(WebSocketDisconnect) as exc_info:
            with rejected_client.websocket_connect("/ws/participant"):
                pass
        assert exc_info.value.code == 4403

        # 2. 切回自由入池模式，导入 Excel 名单后应同步刷新 game_engine 缓存
        admin.put(
            "/api/v1/admin/session",
            json={
                "title": "P0 开放场",
                "scene_preset": "annual_party",
                "join_mode": "open",
                "expected_capacity": 100,
                "allow_join": True,
            },
        )
        wb = openpyxl.Workbook()
        ws = wb.active
        assert ws is not None
        ws.append(["姓名", "分组", "工号"])
        ws.append(["导入员工", "研发部", "E1001"])
        xlsx_buf = io.BytesIO()
        wb.save(xlsx_buf)
        imp = admin.post(
            "/api/v1/admin/roster/import-excel",
            files={
                "file": (
                    "roster.xlsx",
                    xlsx_buf.getvalue(),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                )
            },
        )
        assert imp.status_code == 200
        assert imp.json()["imported_count"] == 1
        assert len(app.state.game_engine._participant_meta) == 1

        # 3. 手机端报名并中奖后，携带原 Cookie 重复 apply 返回真实 tickets 且不重复广播 participant_joined
        mobile = TestClient(app)
        apply1 = mobile.post(
            "/api/v1/participant/apply",
            json={"display_name": "幸运观众", "group_name": "技术部", "identifier_code": "13911112222"},
        )
        assert apply1.status_code == 200
        mobile_pid = apply1.json()["participant"]["id"]

        prize = admin.post(
            "/api/v1/admin/prizes",
            json={"name": "一等奖", "reward_desc": "礼盒", "total_quota": 1, "batch_size": 1},
        ).json()
        draw_res = admin.post(
            "/api/v1/admin/raffle/draw",
            json={
                "prize_tier_id": prize["id"],
                "count": 1,
                "candidate_participant_ids": [mobile_pid],
            },
        )
        assert draw_res.status_code == 200
        win_code = draw_res.json()[0]["redemption_code"]

        with admin.websocket_connect("/ws/stage") as stage_ws:
            reapply = mobile.post(
                "/api/v1/participant/apply",
                json={"display_name": "幸运观众", "group_name": "技术部", "identifier_code": "13911112222"},
            )
            assert reapply.status_code == 200
            reapply_data = reapply.json()
            assert len(reapply_data["tickets"]) == 1
            assert reapply_data["tickets"][0]["redemption_code"] == win_code

            # 发送 ping 验证期间没有收到重复的 participant_joined 广播
            stage_ws.send_json({"type": "ping"})
            assert stage_ws.receive_json() == {"type": "pong"}

        # 4. 同用户多连接顶号 + 会话更新广播至 /ws/participant + WS 弹幕与拔河限流
        admin.post("/api/v1/admin/game/command", json={"action": "tug_start"})
        with mobile.websocket_connect("/ws/participant") as ws_old:
            assert ws_old.receive_json()["t"] == "sync"
            with mobile.websocket_connect("/ws/participant") as ws_new:
                assert ws_new.receive_json()["t"] == "sync"
                # 仅保留 1 条活跃连接
                assert len(app.state.broadcast_hub._participant_sockets[mobile_pid]) == 1

                # 会话更新应向 /ws/participant 广播 session_updated
                admin.patch(
                    "/api/v1/admin/session",
                    json={
                        "title": "P0 实时更新标题",
                        "scene_preset": "annual_party",
                        "join_mode": "open",
                        "expected_capacity": 100,
                        "allow_join": True,
                    },
                )
                assert ws_new.receive_json() == {"type": "session_updated"}

                # 1 秒内连发 3 条弹幕仅第 1 条被引擎接收
                for idx in range(3):
                    ws_new.send_json({"type": "send_barrage", "content": f"弹幕{idx}"})

                # 1 秒内连发 15 次 tug_batch（每次 delta=999），限流仅生效 10 次且每次裁剪为 25 -> 总分 250
                for _ in range(15):
                    ws_new.send_json({"type": "tug_batch", "delta": 999})

                ws_new.send_json({"type": "ping"})
                assert ws_new.receive_json() == {"type": "pong"}

        state_now = app.state.game_engine.build_stage_state()
        assert len(state_now.recent_barrages) == 1
        assert state_now.recent_barrages[0].content == "弹幕0"
        assert state_now.red_score + state_now.blue_score == 250


def test_media_magic_bytes_nosniff_and_custom_url_validation(tmp_path: Path) -> None:
    """验证媒体上传魔数校验、/media 响应 X-Content-Type-Options: nosniff 与自定义媒体 URL 校验"""
    settings = _build_settings(tmp_path, "media_p0.db")
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin:
        _bootstrap_admin(admin, settings.host_admin_token)

        # 1. 伪装为 .png 的 HTML 文件应被魔数校验拒绝
        spoofed_png = admin.post(
            "/api/v1/admin/media/upload",
            data={"category": "image"},
            files={"file": ("evil.png", b"<html><script>alert(1)</script></html>", "image/png")},
        )
        assert spoofed_png.status_code == 400

        # 2. 伪装为 .mp3 的纯文本应被魔数校验拒绝
        spoofed_mp3 = admin.post(
            "/api/v1/admin/media/upload",
            data={"category": "audio"},
            files={"file": ("evil.mp3", b"not-an-mp3-audio-file", "audio/mpeg")},
        )
        assert spoofed_mp3.status_code == 400

        # 3. 合法 PNG 上传成功且 GET /media/<file> 带有 X-Content-Type-Options: nosniff
        valid_png = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRvalid-png"
        ok_resp = admin.post(
            "/api/v1/admin/media/upload",
            data={"category": "image"},
            files={"file": ("ok.png", valid_png, "image/png")},
        )
        assert ok_resp.status_code == 200
        fetched = admin.get(ok_resp.json()["url"])
        assert fetched.status_code == 200
        assert fetched.headers.get("x-content-type-options") == "nosniff"

        # 4. 非法自定义媒体 URL 应被 422 拒绝（Schema 校验）
        for bad_url in (
            "https://evil.example.com/bg.png",
            "javascript:alert(1)",
            "/media/../secret.db",
            "/media/sub/../../etc/passwd",
        ):
            bad_cfg = admin.put(
                "/api/v1/admin/custom-config",
                json={"logo_url": bad_url},
            )
            assert bad_cfg.status_code == 422

    # 直接验证 CustomBrandingConfig 合法与非法边界
    valid_cfg = CustomBrandingConfig(
        logo_url="/media/abc.png",
        stage_bg_url="",
        bgm_audio_url=None,
        fanfare_audio_url="/media/fanfare.mp3",
        sfx_audio_url="/media/sfx.wav",
    )
    assert valid_cfg.logo_url == "/media/abc.png"
    assert valid_cfg.stage_bg_url is None

    with pytest.raises(ValidationError):
        CustomBrandingConfig(sfx_audio_url="http://10.0.0.1/sfx.wav")
