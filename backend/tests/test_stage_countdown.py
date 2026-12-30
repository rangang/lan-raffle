import time
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import AppSettings
from app.main import create_app


def _build_test_settings(tmp_path: Path) -> AppSettings:
    """构建大屏倒计时测试专用隔离配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "stage_countdown.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="countdown-admin-secret-2026",
    )


def _bootstrap_admin_client(client: TestClient, token: str) -> None:
    """模拟本机导播控制台握手换取 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"x-bootstrap-token": token},
    )
    assert resp.status_code == 200
    assert resp.json() == {"authenticated": True}


def test_countdown_requires_admin_auth(tmp_path: Path) -> None:
    """未鉴权切换大屏倒计时模式应返回 HTTP 403"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))

    with TestClient(app) as client:
        resp = client.put(
            "/api/v1/admin/stage/control",
            json={"visual_mode": "countdown"},
        )
        assert resp.status_code == 403


def test_countdown_duration_lifecycle(tmp_path: Path) -> None:
    """自由时长模式应完整支持 start / 运行中改文案不重置计时 / pause / resume / celebrate / reset"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        # 切入倒计时并设置自由时长 60 秒
        setup_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={
                "visual_mode": "countdown",
                "countdown": {
                    "mode": "duration",
                    "duration_sec": 60,
                    "title": "盛典开场倒计时",
                    "celebration_title": "盛典正式启幕！",
                },
            },
        )
        assert setup_resp.status_code == 200
        state = setup_resp.json()
        assert state["visual_mode"] == "countdown"
        assert state["countdown"]["status"] == "idle"
        assert state["countdown"]["duration_sec"] == 60
        assert state["countdown"]["remaining_ms"] == 60000

        # 开始倒计时
        start_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "start"},
        )
        assert start_resp.status_code == 200
        started = start_resp.json()["countdown"]
        assert started["status"] == "running"
        assert isinstance(started["end_at_ms"], int)
        assert started["end_at_ms"] > started["server_now_ms"]
        original_end_at = started["end_at_ms"]

        # 运行中修改文案，不得重置正在运行的 end_at_ms
        edit_copy_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={
                "countdown": {
                    "title": "2027 跨年倒计时",
                    "celebration_title": "2027 新年快乐！",
                }
            },
        )
        assert edit_copy_resp.status_code == 200
        edited = edit_copy_resp.json()["countdown"]
        assert edited["status"] == "running"
        assert edited["end_at_ms"] == original_end_at
        assert edited["title"] == "2027 跨年倒计时"
        assert edited["celebration_title"] == "2027 新年快乐！"

        # 暂停倒计时
        pause_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "pause"},
        )
        assert pause_resp.status_code == 200
        paused = pause_resp.json()["countdown"]
        assert paused["status"] == "paused"
        assert paused["end_at_ms"] is None
        assert 0 < paused["remaining_ms"] <= 60000

        # 继续倒计时
        resume_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "resume"},
        )
        assert resume_resp.status_code == 200
        resumed = resume_resp.json()["countdown"]
        assert resumed["status"] == "running"
        assert isinstance(resumed["end_at_ms"], int)
        assert resumed["end_at_ms"] > resumed["server_now_ms"]

        # 手动立即触发烟花庆祝
        celebrate_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "celebrate"},
        )
        assert celebrate_resp.status_code == 200
        celebrating = celebrate_resp.json()["countdown"]
        assert celebrating["status"] == "celebrating"
        assert celebrating["remaining_ms"] == 0
        assert celebrating["end_at_ms"] is None

        # 重置回待机
        reset_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "reset"},
        )
        assert reset_resp.status_code == 200
        reset_state = reset_resp.json()["countdown"]
        assert reset_state["status"] == "idle"
        assert reset_state["remaining_ms"] == 60000
        assert reset_state["end_at_ms"] is None


def test_countdown_target_time_and_past_timestamp(tmp_path: Path) -> None:
    """目标时刻模式支持未来时刻倒数、拒绝暂停、且过去时刻开始直接进入庆祝态"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        future_ms = int(time.time() * 1000) + 120_000
        start_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={
                "visual_mode": "countdown",
                "countdown": {
                    "mode": "target_time",
                    "target_timestamp_ms": future_ms,
                },
                "countdown_action": "start",
            },
        )
        assert start_resp.status_code == 200
        started = start_resp.json()["countdown"]
        assert started["mode"] == "target_time"
        assert started["status"] == "running"
        assert started["end_at_ms"] == future_ms

        # 目标时刻模式不支持暂停，返回 400 且原状态不受破坏
        pause_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={"countdown_action": "pause"},
        )
        assert pause_resp.status_code == 400

        # 过去的目标时刻点击开始，直接进入 celebrating 态且 remaining_ms == 0
        past_ms = int(time.time() * 1000) - 5_000
        past_resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={
                "countdown": {
                    "mode": "target_time",
                    "target_timestamp_ms": past_ms,
                },
                "countdown_action": "start",
            },
        )
        assert past_resp.status_code == 200
        past_state = past_resp.json()["countdown"]
        assert past_state["status"] == "celebrating"
        assert past_state["remaining_ms"] == 0


def test_countdown_text_sanitization_and_init_server_now(tmp_path: Path) -> None:
    """文案应经清洗，且 /api/v1/stage/init 返回最新 server_now_ms"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        resp = admin_client.put(
            "/api/v1/admin/stage/control",
            json={
                "visual_mode": "countdown",
                "countdown": {
                    "title": "  跨年倒计时\x00  ",
                    "celebration_title": "  新年快乐\n  ",
                },
            },
        )
        assert resp.status_code == 200
        cd = resp.json()["countdown"]
        assert cd["title"] == "跨年倒计时"
        assert cd["celebration_title"] == "新年快乐"
        first_server_now = cd["server_now_ms"]
        assert isinstance(first_server_now, int) and first_server_now > 0

        time.sleep(0.02)
        init_resp = admin_client.get("/api/v1/stage/init")
        assert init_resp.status_code == 200
        init_cd = init_resp.json()["stage_control"]["countdown"]
        assert init_cd["server_now_ms"] >= first_server_now
