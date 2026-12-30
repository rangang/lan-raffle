import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.core import sensitive_filter
from app.core.config import AppSettings
from app.main import create_app
from app.model.base import (
    Base,
    create_session_factory,
    create_wal_async_engine,
    ensure_sqlite_schema_migrations,
)
from app.repository import session_repo, snapshot_repo


def _build_test_settings(tmp_path: Path) -> AppSettings:
    """构建自定义媒体与配置测试专用隔离配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "custom_media_config.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="custom-admin-secret-2026",
    )


def _bootstrap_admin_client(client: TestClient, token: str) -> None:
    """模拟本机导播控制台握手换取 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"x-bootstrap-token": token},
    )
    assert resp.status_code == 200
    assert resp.json() == {"authenticated": True}


def test_media_upload_requires_admin_auth(tmp_path: Path) -> None:
    """未鉴权上传媒体与更新自定义配置应返回 HTTP 403"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))

    with TestClient(app) as client:
        upload_resp = client.post(
            "/api/v1/admin/media/upload",
            data={"category": "image"},
            files={"file": ("logo.png", b"\x89PNG\r\n\x1a\nfake", "image/png")},
        )
        assert upload_resp.status_code == 403

        cfg_resp = client.put(
            "/api/v1/admin/custom-config",
            json={"subtitle": "UNAUTHORIZED"},
        )
        assert cfg_resp.status_code == 403


def test_media_upload_rejects_disallowed_extensions(tmp_path: Path) -> None:
    """非法扩展名（如 .exe / .html）上传应被 400 拒绝"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        for bad_name in ("payload.exe", "xss.html", "script.js"):
            resp = admin_client.post(
                "/api/v1/admin/media/upload",
                data={"category": "image"},
                files={"file": (bad_name, b"malicious-bytes", "application/octet-stream")},
            )
            assert resp.status_code == 400

        bad_audio_resp = admin_client.post(
            "/api/v1/admin/media/upload",
            data={"category": "audio"},
            files={"file": ("shell.html", b"<html></html>", "text/html")},
        )
        assert bad_audio_resp.status_code == 400


def test_media_upload_png_and_mp3_and_static_serving(tmp_path: Path) -> None:
    """合法 PNG 图片与 MP3 音频上传成功，且可通过 GET /media/<filename> 取回原字节"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDRfake-png-content-2026"
    mp3_bytes = b"ID3\x03\x00\x00\x00\x00\x00\x00fake-mp3-audio-content-2026"

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        img_resp = admin_client.post(
            "/api/v1/admin/media/upload",
            data={"category": "image"},
            files={"file": ("brand_logo.png", png_bytes, "image/png")},
        )
        assert img_resp.status_code == 200
        img_data = img_resp.json()
        assert img_data["category"] == "image"
        assert img_data["filename"].endswith(".png")
        assert img_data["url"] == f"/media/{img_data['filename']}"

        audio_resp = admin_client.post(
            "/api/v1/admin/media/upload",
            data={"category": "audio"},
            files={"file": ("bgm.mp3", mp3_bytes, "audio/mpeg")},
        )
        assert audio_resp.status_code == 200
        audio_data = audio_resp.json()
        assert audio_data["category"] == "audio"
        assert audio_data["filename"].endswith(".mp3")
        assert audio_data["url"] == f"/media/{audio_data['filename']}"

        # 公开客户端直接通过 /media/<filename> 读取原字节
        fetched_img = admin_client.get(img_data["url"])
        assert fetched_img.status_code == 200
        assert fetched_img.content == png_bytes

        fetched_audio = admin_client.get(audio_data["url"])
        assert fetched_audio.status_code == 200
        assert fetched_audio.content == mp3_bytes


def test_custom_config_updates_branding_audio_and_dynamic_blocklist(tmp_path: Path) -> None:
    """更新自定义配置后，敏感词即时拦截入池昵称，大屏与手机端接口均返回最新配置"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    try:
        with TestClient(app) as admin_client:
            _bootstrap_admin_client(admin_client, settings.host_admin_token)

            custom_payload = {
                "subtitle": "2026 巅峰盛典 · 专属大屏",
                "logo_url": "/media/custom_logo.png",
                "stage_bg_url": "/media/custom_bg.jpg",
                "stage_bg_opacity": 0.6,
                "custom_primary_color": "#ff6600",
                "mobile_welcome_text": "欢迎来到 2026 年度盛典",
                "qr_guide_text": "扫码连接现场局域网 Wi-Fi",
                "bgm_audio_url": "/media/theme_bgm.mp3",
                "fanfare_audio_url": "/media/fanfare.mp3",
                "sfx_audio_url": "/media/sfx.wav",
                "custom_blocked_words": ["内部机密"],
            }
            update_resp = admin_client.put(
                "/api/v1/admin/custom-config",
                json=custom_payload,
            )
            assert update_resp.status_code == 200
            session_body = update_resp.json()
            assert session_body["custom_config"]["logo_url"] == "/media/custom_logo.png"
            assert session_body["custom_config"]["stage_bg_url"] == "/media/custom_bg.jpg"
            assert session_body["custom_config"]["bgm_audio_url"] == "/media/theme_bgm.mp3"
            assert session_body["custom_config"]["custom_blocked_words"] == ["内部机密"]

            # 1. 新敏感词立刻拦截手机端入池昵称
            mobile_client = TestClient(app)
            blocked_apply = mobile_client.post(
                "/api/v1/participant/apply",
                json={
                    "display_name": "我是内部机密泄露者",
                    "group_name": "测试组",
                    "identifier_code": "13800138000",
                },
            )
            assert blocked_apply.status_code == 400

            # 2. /api/v1/stage/init 返回自定义配置
            stage_resp = admin_client.get("/api/v1/stage/init")
            assert stage_resp.status_code == 200
            stage_cfg = stage_resp.json()["custom_config"]
            assert stage_cfg["subtitle"] == "2026 巅峰盛典 · 专属大屏"
            assert stage_cfg["logo_url"] == "/media/custom_logo.png"
            assert stage_cfg["stage_bg_url"] == "/media/custom_bg.jpg"
            assert stage_cfg["stage_bg_opacity"] == 0.6
            assert stage_cfg["custom_primary_color"] == "#ff6600"
            assert stage_cfg["bgm_audio_url"] == "/media/theme_bgm.mp3"

            # 3. /api/v1/participant/me 返回自定义配置
            me_resp = mobile_client.get("/api/v1/participant/me")
            assert me_resp.status_code == 200
            me_cfg = me_resp.json()["custom_config"]
            assert me_cfg["logo_url"] == "/media/custom_logo.png"
            assert me_cfg["mobile_welcome_text"] == "欢迎来到 2026 年度盛典"
            assert me_cfg["custom_primary_color"] == "#ff6600"
    finally:
        # NOTE: 清理进程级自定义敏感词状态，避免污染后续测试用例
        sensitive_filter.set_custom_blocked_words([])


def test_prize_image_url_and_mosaic_image_url_passthrough(tmp_path: Path) -> None:
    """带 image_url 的奖项开奖返回 prize_image_url，马赛克猜图透传 mosaic_image_url"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        # 准备 1 名参与者
        mobile_client = TestClient(app)
        apply_resp = mobile_client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "林晓月",
                "group_name": "产品部",
                "identifier_code": "13900139009",
            },
        )
        assert apply_resp.status_code == 200

        # 创建带 image_url 的奖项
        prize_resp = admin_client.post(
            "/api/v1/admin/prizes",
            json={
                "name": "锦鲤大奖",
                "reward_desc": "定制纯金纪念币",
                "total_quota": 1,
                "batch_size": 1,
                "image_url": "/media/gold_coin.png",
            },
        )
        assert prize_resp.status_code == 200
        prize_data = prize_resp.json()
        assert prize_data["image_url"] == "/media/gold_coin.png"

        # 开奖结果返回 prize_image_url
        draw_resp = admin_client.post(
            "/api/v1/admin/raffle/draw",
            json={"prize_tier_id": prize_data["id"], "count": 1},
        )
        assert draw_resp.status_code == 200
        winners = draw_resp.json()
        assert len(winners) == 1
        assert winners[0]["prize_image_url"] == "/media/gold_coin.png"

        # 大屏初始化数据中的奖项与近期中奖均包含图片地址
        stage_resp = admin_client.get("/api/v1/stage/init")
        assert stage_resp.status_code == 200
        stage_data = stage_resp.json()
        assert stage_data["prizes"][0]["image_url"] == "/media/gold_coin.png"
        assert stage_data["recent_winners"][0]["prize_image_url"] == "/media/gold_coin.png"

        # 马赛克猜图携带 image_url 后正确透传至 StageGameStateView.mosaic_image_url
        mosaic_resp = admin_client.post(
            "/api/v1/admin/game/command",
            json={
                "action": "mosaic_start",
                "mosaic_puzzle": {
                    "prompt": "猜猜这是哪位高管的童年照？",
                    "puzzle_key": "custom_upload",
                    "image_url": "/media/boss_childhood.png",
                    "options": ["张总", "李总", "王总", "赵总"],
                    "correct_index": 1,
                    "duration_sec": 20,
                },
            },
        )
        assert mosaic_resp.status_code == 200
        game_state = mosaic_resp.json()
        assert game_state["active_game"] == "mosaic_reveal"
        assert game_state["mosaic_image_url"] == "/media/boss_childhood.png"


@pytest.mark.asyncio
async def test_sqlite_schema_migration_and_legacy_snapshot_restore(tmp_path: Path) -> None:
    """验证旧版无新列的 SQLite 库可自动无损迁移，且旧版 JSON 快照可安全恢复"""
    legacy_db_path = tmp_path / "legacy.db"
    # 手工构造缺少 custom_config_json 与 image_url 的旧版表结构
    with sqlite3.connect(legacy_db_path) as conn:
        conn.execute(
            """
            CREATE TABLE event_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title VARCHAR(80) NOT NULL,
                scene_preset VARCHAR(32) NOT NULL,
                join_mode VARCHAR(32) NOT NULL,
                entry_pin VARCHAR(8),
                expected_capacity INTEGER NOT NULL,
                allow_join BOOLEAN NOT NULL,
                preferred_ip VARCHAR(64),
                created_at DATETIME NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE prize_tiers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id INTEGER NOT NULL,
                name VARCHAR(64) NOT NULL,
                reward_desc VARCHAR(120) NOT NULL,
                total_quota INTEGER NOT NULL,
                batch_size INTEGER NOT NULL,
                allow_repeat_win BOOLEAN NOT NULL,
                target_group VARCHAR(64),
                visual_theme VARCHAR(32) NOT NULL,
                sort_order INTEGER NOT NULL
            )
            """
        )
        conn.execute(
            """
            INSERT INTO event_sessions
            (id, title, scene_preset, join_mode, entry_pin, expected_capacity, allow_join, preferred_ip, created_at)
            VALUES (1, '旧版场次', 'annual_party', 'open', NULL, 100, 1, NULL, '2026-01-01T00:00:00+00:00')
            """
        )
        conn.commit()

    engine = create_wal_async_engine(legacy_db_path)
    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        await ensure_sqlite_schema_migrations(engine)

        factory = create_session_factory(engine)
        async with factory() as db:
            active = await session_repo.get_or_create_active_session(db)
            assert active.title == "旧版场次"
            assert active.custom_config_json == "{}"

            # 构造缺失 custom_config_json 与 image_url 的旧版快照文件并执行恢复
            legacy_snapshot = tmp_path / "snapshot_20260101_000000_000000_legacy.json"
            legacy_snapshot.write_text(
                json.dumps(
                    {
                        "reason": "legacy",
                        "created_at": "2026-01-01T00:00:00+00:00",
                        "sessions": [
                            {
                                "id": 1,
                                "title": "旧快照恢复场次",
                                "scene_preset": "annual_party",
                                "join_mode": "open",
                                "entry_pin": None,
                                "expected_capacity": 120,
                                "allow_join": True,
                                "preferred_ip": None,
                                "created_at": "2026-01-01T00:00:00+00:00",
                            }
                        ],
                        "participants": [],
                        "prizes": [
                            {
                                "id": 1,
                                "session_id": 1,
                                "name": "一等奖",
                                "reward_desc": "平板电脑",
                                "total_quota": 2,
                                "batch_size": 1,
                                "allow_repeat_win": False,
                                "target_group": None,
                                "visual_theme": "sphere_3d",
                                "sort_order": 1,
                            }
                        ],
                        "wins": [],
                        "rounds": [],
                    },
                    ensure_ascii=False,
                ),
                encoding="utf-8",
            )
            await snapshot_repo.restore_from_snapshot(db, legacy_snapshot)
            restored = await session_repo.get_or_create_active_session(db)
            assert restored.title == "旧快照恢复场次"
            assert restored.custom_config_json == "{}"
    finally:
        await engine.dispose()


def test_stage_control_update_and_init_sync(tmp_path: Path) -> None:
    """验证主控台遥控大屏显示模式、元素显隐与音频状态，并同步至 /stage/init 与 /admin/dashboard"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as client:
        # 未鉴权请求必须被拒绝
        unauth_resp = client.put(
            "/api/v1/admin/stage/control",
            json={"visual_mode": "lucky_wheel"},
        )
        assert unauth_resp.status_code == 403

        _bootstrap_admin_client(client, settings.host_admin_token)

        # 初始状态检查
        init_before = client.get("/api/v1/stage/init")
        assert init_before.status_code == 200
        ctrl_before = init_before.json()["stage_control"]
        assert ctrl_before["visual_mode"] == "auto"
        assert ctrl_before["show_qr"] is True
        assert ctrl_before["bgm_playing"] is False
        assert ctrl_before["master_muted"] is True

        # 主控台更新显示模式、隐藏二维码与人数，并开启背景音乐（应自动解除静音）
        update_resp = client.put(
            "/api/v1/admin/stage/control",
            json={
                "visual_mode": "lucky_wheel",
                "show_qr": False,
                "show_participant_count": False,
                "bgm_playing": True,
                "bgm_volume": 0.6,
                "dismiss_spotlight": True,
            },
        )
        assert update_resp.status_code == 200
        updated = update_resp.json()
        assert updated["visual_mode"] == "lucky_wheel"
        assert updated["show_qr"] is False
        assert updated["show_participant_count"] is False
        assert updated["show_prize_badge"] is True
        assert updated["bgm_playing"] is True
        assert updated["master_muted"] is False
        assert updated["bgm_volume"] == 0.6

        # /stage/init 与 /admin/dashboard 均应返回同步后的最新状态
        init_after = client.get("/api/v1/stage/init")
        assert init_after.status_code == 200
        assert init_after.json()["stage_control"] == updated

        dash_resp = client.get("/api/v1/admin/dashboard")
        assert dash_resp.status_code == 200
        assert dash_resp.json()["stage_control"] == updated
