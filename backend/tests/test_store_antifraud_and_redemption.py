from pathlib import Path
import pytest
from fastapi.testclient import TestClient

from app.api import participant_router
from app.core.config import AppSettings
from app.core.rate_limiter import SlidingWindowRateLimiter
from app.main import create_app


def _build_test_settings(tmp_path: Path) -> AppSettings:
    """构建测试用隔离配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "store_antifraud.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="store-admin-secret-2026",
    )


def test_sliding_window_rate_limiter_window_and_cleanup(monkeypatch: pytest.MonkeyPatch) -> None:
    """验证内存滑动窗口限流器在窗口内拦截超限请求、过期后释放并自动清理空 key"""
    now_holder = {"t": 100.0}
    monkeypatch.setattr("app.core.rate_limiter.time.monotonic", lambda: now_holder["t"])

    limiter = SlidingWindowRateLimiter(max_requests=3, window_seconds=10.0)

    # 窗口内前 3 次放行，第 4 次拦截
    assert limiter.allow("192.168.1.55") is True
    assert limiter.allow("192.168.1.55") is True
    assert limiter.allow("192.168.1.55") is True
    assert limiter.allow("192.168.1.55") is False

    # 另一个来源 IP 独立计数
    assert limiter.allow("192.168.1.88") is True

    # 推进 10.5 秒后窗口过期，原 IP 恢复放行，且不再活跃的 192.168.1.88 自动被清理
    now_holder["t"] = 110.5
    assert limiter.allow("192.168.1.55") is True
    assert "192.168.1.88" not in limiter._buckets  # noqa: SLF001


def test_apply_rate_limit_blocks_sixth_request_from_lan_ip(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """验证同一局域网 IP 连续清空 Cookie 刷号时第 6 次申请返回 HTTP 429，且不影响已有 Cookie 设备"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))
    monkeypatch.setattr(participant_router, "extract_client_host", lambda _req: "192.168.1.55")

    with TestClient(app):
        first_device: TestClient | None = None
        for idx in range(5):
            device_client = TestClient(app)
            resp = device_client.post(
                "/api/v1/participant/apply",
                json={
                    "display_name": f"顾客{idx + 1}",
                    "group_name": "门店桌台",
                    "identifier_code": f"RCPT-{idx + 1:04d}",
                },
            )
            assert resp.status_code == 200
            if idx == 0:
                first_device = device_client

        # 第 6 次无 Cookie 新申请被 429 拦截
        sixth_client = TestClient(app)
        blocked_resp = sixth_client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "刷号顾客6",
                "group_name": "门店桌台",
                "identifier_code": "RCPT-0006",
            },
        )
        assert blocked_resp.status_code == 429
        assert blocked_resp.json()["detail"] == "操作过于频繁，请稍后再试"

        # 已携带有效 Cookie 的老设备重新调用仍正常返回 200
        assert first_device is not None
        repeat_resp = first_device.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "顾客1",
                "group_name": "门店桌台",
                "identifier_code": "RCPT-0001",
            },
        )
        assert repeat_resp.status_code == 200


def test_duplicate_receipt_identifier_blocked_on_second_device(tmp_path: Path) -> None:
    """验证相同小票号被第二台手机重复提交时返回 HTTP 400 防刷拦截"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))

    with TestClient(app):
        device_a = TestClient(app)
        resp_a = device_a.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "首台手机顾客",
                "group_name": "A区",
                "identifier_code": "RECEIPT-8899",
            },
        )
        assert resp_a.status_code == 200

        device_b = TestClient(app)
        resp_b = device_b.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "第二台冒领顾客",
                "group_name": "B区",
                "identifier_code": "RECEIPT-8899",
            },
        )
        assert resp_b.status_code == 400
        assert resp_b.json()["detail"] == "该小票号或标识码已被其他设备使用，请勿重复提交"


def test_redeem_code_pushes_realtime_ticket_redeemed_event(tmp_path: Path) -> None:
    """验证管理员核销 6 位码瞬间，已连接 /ws/participant 的中奖者手机实时收到 ticket_redeemed 单播"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))

    with TestClient(app) as admin_client:
        # 1. 导播本机握手获取 HttpOnly Host Cookie 并创建奖项
        boot_resp = admin_client.post(
            "/api/v1/admin/bootstrap-cookie",
            headers={"X-Bootstrap-Token": "store-admin-secret-2026"},
        )
        assert boot_resp.status_code == 200

        prize_resp = admin_client.post(
            "/api/v1/admin/prizes",
            json={
                "name": "门店免单大奖",
                "reward_desc": "消费全额免单券",
                "total_quota": 1,
                "batch_size": 1,
                "allow_repeat_win": False,
            },
        )
        assert prize_resp.status_code == 200
        prize_id = prize_resp.json()["id"]

        # 2. 顾客扫码入池并建立手机端 WebSocket 长连接
        mobile_client = TestClient(app)
        join_resp = mobile_client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "幸运顾客",
                "group_name": "收银台",
                "identifier_code": "RECEIPT-2026",
            },
        )
        assert join_resp.status_code == 200

        with mobile_client.websocket_connect("/ws/participant") as mobile_ws:
            init_frame = mobile_ws.receive_json()
            assert init_frame["t"] == "sync"

            # 3. 管理员开奖 -> 中奖者手机实时收到 personal_win
            draw_resp = admin_client.post(
                "/api/v1/admin/raffle/draw",
                json={"prize_tier_id": prize_id, "count": 1, "require_currently_online": True},
            )
            assert draw_resp.status_code == 200
            winners = draw_resp.json()
            assert len(winners) == 1
            win_record_id = winners[0]["win_record_id"]
            redemption_code = winners[0]["redemption_code"]

            win_msg = mobile_ws.receive_json()
            assert win_msg["type"] == "personal_win"
            assert win_msg["ticket"]["win_record_id"] == win_record_id
            assert win_msg["ticket"]["redemption_code"] == redemption_code

            # 4. 管理员核销 6 位码 -> 手机端立即收到 ticket_redeemed 单播事件
            redeem_resp = admin_client.post(
                "/api/v1/admin/raffle/redeem",
                json={"redemption_code": redemption_code},
            )
            assert redeem_resp.status_code == 200

            redeemed_msg = mobile_ws.receive_json()
            assert redeemed_msg == {
                "type": "ticket_redeemed",
                "win_record_id": win_record_id,
                "redemption_code": redemption_code,
            }
