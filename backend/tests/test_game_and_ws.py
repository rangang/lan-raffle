import asyncio
from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.core.config import AppSettings
from app.main import create_app
from app.service.broadcast_hub import AsymmetricBroadcastHub


def test_full_api_security_and_three_mvp_games(tmp_path: Path) -> None:
    """验证本机鉴权隔离、三大互动游戏全链路、防路径穿越与畸形 WebSocket 消息容错"""
    settings = AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "e2e.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="e2e-admin-secret",
    )
    app = create_app(custom_settings=settings)

    with TestClient(app) as client:
        # 1. 未携带 Host Token 调用控制台接口必须被 403 拦截
        forbidden_resp = client.get("/api/v1/admin/dashboard")
        assert forbidden_resp.status_code == 403

        # 2. 本机握手换取 HttpOnly Host Cookie
        boot_resp = client.post(
            "/api/v1/admin/bootstrap-cookie",
            headers={"X-Bootstrap-Token": "e2e-admin-secret"},
        )
        assert boot_resp.status_code == 200
        assert "lan_host_token" in boot_resp.cookies

        dash_resp = client.get("/api/v1/admin/dashboard")
        assert dash_resp.status_code == 200

        # 3. 两名观众扫码入池（自动均衡分入红、蓝阵营）
        p1_client = TestClient(app)
        r1 = p1_client.post(
            "/api/v1/participant/apply",
            json={"display_name": "红方选手", "group_name": "一队", "identifier_code": "13800012222"},
        )
        assert r1.status_code == 200
        assert r1.json()["participant"]["camp"] == "red"

        p2_client = TestClient(app)
        r2 = p2_client.post(
            "/api/v1/participant/apply",
            json={"display_name": "蓝方选手", "group_name": "二队", "identifier_code": "13900013333"},
        )
        assert r2.status_code == 200
        assert r2.json()["participant"]["camp"] == "blue"

        # 4. 启动一站到底淘汰赛，红方答对、蓝方答错 -> 幸存者仅剩红方 1 人
        q_resp = client.post(
            "/api/v1/admin/game/command",
            json={
                "action": "quiz_push_question",
                "question": {
                    "prompt": "纯局域网千人会场推荐子网掩码是？",
                    "options": ["/24", "/22", "/30"],
                    "correct_index": 1,
                    "time_limit_sec": 8,
                },
            },
        )
        assert q_resp.status_code == 200

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2:
            # 消费连接初始化推送的 1Hz 极简同步帧
            init_frame1 = ws1.receive_json()
            assert init_frame1["t"] == "sync"
            init_frame2 = ws2.receive_json()
            assert init_frame2["t"] == "sync"

            # 发送畸形类型消息（如非整数 option_index / 非法 JSON 文本）不应断开连接
            ws1.send_text("not-a-json-payload")
            ws1.send_json({"type": "quiz_answer", "option_index": "invalid"})
            ws1.send_json({"type": "quiz_answer", "option_index": 1})
            ws2.send_json({"type": "quiz_answer", "option_index": 0})
            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"

        reveal_resp = client.post(
            "/api/v1/admin/game/command",
            json={"action": "quiz_reveal_answer"},
        )
        assert reveal_resp.status_code == 200
        assert reveal_resp.json()["survivor_count"] == 1

        # 5. 启动红蓝大拔河，红方上报 200ms 聚合连击 -> 结算后红方胜出并解锁双倍抽奖权重
        client.post("/api/v1/admin/game/command", json={"action": "tug_start", "duration_sec": 30})
        with p1_client.websocket_connect("/ws/participant") as ws1:
            assert ws1.receive_json()["t"] == "sync"
            # 畸形 delta 及 <= 0 的 delta 应优雅忽略，随后正常 delta 应生效
            ws1.send_json({"type": "tug_batch", "delta": "abc"})
            ws1.send_json({"type": "tug_batch", "delta": 0})
            ws1.send_json({"type": "tug_batch", "delta": -5})
            ws1.send_json({"type": "tug_batch", "delta": 18})
            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"

        finish_tug = client.post(
            "/api/v1/admin/game/command",
            json={"action": "tug_finish", "double_winner_camp_weight": True},
        )
        assert finish_tug.status_code == 200
        assert finish_tug.json()["red_score"] == 18

        me_after_tug = p1_client.get("/api/v1/participant/me").json()
        assert me_after_tug["participant"]["weight_bonus"] == 2

        # 6. 开启星光弹幕墙与福袋雨 -> 发弹幕 + 定格弹幕抽锦鲤 + 抢福袋
        client.post(
            "/api/v1/admin/game/command",
            json={"action": "lucky_bag_start", "bag_reward_quota": 1},
        )
        with p1_client.websocket_connect("/ws/participant") as ws1:
            assert ws1.receive_json()["t"] == "sync"
            ws1.send_json({"type": "send_barrage", "content": "祝大家新年快乐万事胜意"})
            ws1.send_json({"type": "grab_bag"})
            bag_msg = ws1.receive_json()
            assert bag_msg["type"] == "bag_result"
            assert bag_msg["won"] is True

        freeze_resp = client.post(
            "/api/v1/admin/game/command",
            json={"action": "freeze_barrage_draw"},
        )
        assert freeze_resp.status_code == 200
        assert freeze_resp.json()["frozen_winner"]["content"] == "祝大家新年快乐万事胜意"

        # 7. 快照恢复防路径穿越校验与合法快照恢复后内存名单缓存刷新
        bad_snap = client.post(
            "/api/v1/admin/snapshots/restore",
            json={"snapshot_name": "../e2e.db"},
        )
        assert bad_snap.status_code == 400

        bad_snap2 = client.post(
            "/api/v1/admin/snapshots/restore",
            json={"snapshot_name": "evil.json"},
        )
        assert bad_snap2.status_code == 400

        dash_now = client.get("/api/v1/admin/dashboard").json()
        assert len(dash_now["snapshots"]) >= 1
        valid_snapshot = dash_now["snapshots"][0]
        ok_snap = client.post(
            "/api/v1/admin/snapshots/restore",
            json={"snapshot_name": valid_snapshot},
        )
        assert ok_snap.status_code == 200
        assert ok_snap.json()["restored"] is True

        # 8. 上传接口先鉴权并限制 10MB 体积，且大屏初始化接口脱敏返回
        unauth_client = TestClient(app)
        unauth_upload = unauth_client.post(
            "/api/v1/admin/roster/import-excel",
            files={"file": ("roster.csv", b"name,group\nA,G1\n", "text/csv")},
        )
        assert unauth_upload.status_code == 403

        oversized_upload = client.post(
            "/api/v1/admin/roster/import-excel",
            files={"file": ("big.csv", b"a" * (10 * 1024 * 1024 + 1), "text/csv")},
        )
        assert oversized_upload.status_code == 400

        stage_init = client.get("/api/v1/stage/init")
        assert stage_init.status_code == 200
        assert len(stage_init.json()["participants"]) == 2


@pytest.mark.asyncio
async def test_broadcast_hub_prunes_dead_and_timed_out_sockets(monkeypatch: pytest.MonkeyPatch) -> None:
    """验证广播中心对超时慢连接与断连 socket 自动执行清理，防止连接表泄漏"""
    monkeypatch.setattr("app.service.broadcast_hub.SEND_TIMEOUT_SECONDS", 0.05)

    class _SlowSocket:
        async def accept(self) -> None:
            return None

        async def send_text(self, _text: str) -> None:
            await asyncio.sleep(0.5)

    class _BrokenSocket:
        async def accept(self) -> None:
            return None

        async def send_text(self, _text: str) -> None:
            raise RuntimeError("peer disconnected")

    hub = AsymmetricBroadcastHub()
    slow_ws = _SlowSocket()
    broken_ws = _BrokenSocket()

    await hub.register_participant(101, slow_ws)  # type: ignore[arg-type]
    await hub.register_stage(broken_ws)  # type: ignore[arg-type]

    assert 101 in hub.online_participant_ids
    await hub.broadcast_compact_to_participants({"t": "sync"})
    await hub.broadcast_to_stage({"type": "game_state"})

    assert 101 not in hub.online_participant_ids
    assert len(hub._stage_sockets) == 0
