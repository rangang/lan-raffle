import json
import sqlite3
from pathlib import Path

from fastapi.testclient import TestClient
import pytest

from app.core.config import AppSettings
from app.main import create_app
from app.model.base import (
    create_session_factory,
    create_wal_async_engine,
    ensure_sqlite_schema_migrations,
)
from app.repository import snapshot_repo
from app.service import media_service


def _build_test_settings(tmp_path: Path) -> AppSettings:
    """构建头像功能测试专用隔离配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "avatar_test.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="avatar-admin-secret-2026",
    )


def _bootstrap_admin(client: TestClient, token: str) -> None:
    """换取导播控制台 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"x-bootstrap-token": token},
    )
    assert resp.status_code == 200


def test_participant_avatar_upload_join_stage_and_raffle_flow(tmp_path: Path) -> None:
    """验证头像上传、扫码入池、大屏初始化、开奖透传以及不污染导播品牌素材库"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)
    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIFfake-avatar-jpeg-payload"

    with TestClient(app) as client:
        # 1. 手机端上传头像（无需管理员权限）
        upload_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("selfie.jpg", jpg_bytes, "image/jpeg")},
        )
        assert upload_resp.status_code == 200
        avatar_data = upload_resp.json()
        assert avatar_data["filename"].startswith("avatar_")
        assert avatar_data["url"] == f"/media/{avatar_data['filename']}"

        # 2. 静态文件可正常访问且带 nosniff 安全头
        media_resp = client.get(avatar_data["url"])
        assert media_resp.status_code == 200
        assert media_resp.content == jpg_bytes
        assert media_resp.headers.get("x-content-type-options") == "nosniff"

        # 3. 带头像扫码入池
        join_resp = client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "林星河",
                "group_name": "设计部",
                "identifier_code": "D001",
                "avatar_url": avatar_data["url"],
            },
        )
        assert join_resp.status_code == 200
        joined = join_resp.json()
        assert joined["joined"] is True
        assert joined["participant"]["avatar_url"] == avatar_data["url"]

        # 4. 不带头像扫码入池（另一设备客户端）
        with TestClient(app) as second_client:
            join_no_avatar = second_client.post(
                "/api/v1/participant/apply",
                json={
                    "display_name": "陈默",
                    "group_name": "研发部",
                    "identifier_code": "R002",
                },
            )
            assert join_no_avatar.status_code == 200
            assert join_no_avatar.json()["participant"]["avatar_url"] is None

        # 5. 大屏初始化接口返回正确头像字段
        stage_resp = client.get("/api/v1/stage/init")
        assert stage_resp.status_code == 200
        stage_participants = {
            item["display_name"]: item for item in stage_resp.json()["participants"]
        }
        assert stage_participants["林星河"]["avatar_url"] == avatar_data["url"]
        assert stage_participants["陈默"]["avatar_url"] is None

        # 6. 导播品牌素材库过滤掉 avatar_ 前缀，避免被观众头像刷屏
        with TestClient(app) as admin_client:
            _bootstrap_admin(admin_client, settings.host_admin_token)
            media_list = admin_client.get("/api/v1/admin/media/list")
            assert media_list.status_code == 200
            assert media_list.json()["items"] == []

            # 7. 创建奖项并开奖，验证中奖结果携带 avatar_url
            prize_resp = admin_client.post(
                "/api/v1/admin/prizes",
                json={
                    "name": "特等奖",
                    "reward_desc": "旗舰耳机",
                    "total_quota": 1,
                    "batch_size": 1,
                    "visual_theme": "sphere_3d",
                },
            )
            assert prize_resp.status_code == 200
            prize_id = prize_resp.json()["id"]

            lin_id = stage_participants["林星河"]["id"]
            draw_resp = admin_client.post(
                "/api/v1/admin/raffle/draw",
                json={
                    "prize_tier_id": prize_id,
                    "candidate_participant_ids": [lin_id],
                },
            )
            assert draw_resp.status_code == 200
            winners = draw_resp.json()
            assert len(winners) == 1
            assert winners[0]["avatar_url"] == avatar_data["url"]


def test_participant_avatar_security_and_validation(tmp_path: Path) -> None:
    """验证非法文件头、非法后缀、超大文件、非法外链 avatar_url 与关闭入池拦截"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as client:
        # 伪装 PNG 扩展名的 HTML 脚本应被魔数校验拒绝
        spoof_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
        )
        assert spoof_resp.status_code == 400

        # 不支持的扩展名
        bad_ext_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("anim.gif", b"GIF89a1234", "image/gif")},
        )
        assert bad_ext_resp.status_code == 400

        # 超过 2MB 上限应返回 413
        oversized = b"\xff\xd8\xff" + (b"0" * (media_service.MAX_AVATAR_UPLOAD_BYTES + 10))
        big_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("huge.jpg", oversized, "image/jpeg")},
        )
        assert big_resp.status_code == 413

        # 入池提交外链或路径穿越 avatar_url 应被拒绝
        for bad_url in (
            "https://evil.example/a.png",
            "/media/../etc/passwd",
            "/media/brand_logo.png",
        ):
            bad_apply = client.post(
                "/api/v1/participant/apply",
                json={
                    "display_name": "测试用户",
                    "group_name": "默认分组",
                    "avatar_url": bad_url,
                },
            )
            assert bad_apply.status_code == 400

        # 关闭入池后不允许上传头像
        with TestClient(app) as admin_client:
            _bootstrap_admin(admin_client, settings.host_admin_token)
            upd = admin_client.put(
                "/api/v1/admin/session",
                json={
                    "title": "暂停入池场次",
                    "scene_preset": "annual_party",
                    "join_mode": "open",
                    "expected_capacity": 100,
                    "allow_join": False,
                },
            )
            assert upd.status_code == 200

        closed_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("ok.jpg", b"\xff\xd8\xff\xe0test", "image/jpeg")},
        )
        assert closed_resp.status_code == 400


@pytest.mark.asyncio
async def test_sqlite_migration_adds_avatar_url_column_and_snapshot_roundtrip(
    tmp_path: Path,
) -> None:
    """验证旧 SQLite 数据库无损补齐 avatar_url 列，且快照保存与恢复保留头像字段"""
    db_path = tmp_path / "legacy_avatar.db"
    conn = sqlite3.connect(db_path)
    conn.executescript(
        """
        CREATE TABLE event_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title VARCHAR(80),
            scene_preset VARCHAR(32),
            join_mode VARCHAR(32),
            entry_pin VARCHAR(8),
            expected_capacity INTEGER,
            allow_join BOOLEAN,
            preferred_ip VARCHAR(64),
            created_at DATETIME
        );
        CREATE TABLE prize_tiers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            name VARCHAR(64),
            reward_desc VARCHAR(120),
            total_quota INTEGER,
            batch_size INTEGER,
            allow_repeat_win BOOLEAN,
            target_group VARCHAR(64),
            visual_theme VARCHAR(32),
            sort_order INTEGER
        );
        CREATE TABLE participants (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            lucky_number VARCHAR(24),
            display_name VARCHAR(64),
            group_name VARCHAR(64),
            identifier_code VARCHAR(64),
            camp VARCHAR(16),
            source VARCHAR(24),
            review_status VARCHAR(24),
            session_token VARCHAR(96),
            weight_bonus FLOAT,
            created_at DATETIME
        );
        CREATE TABLE win_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            prize_tier_id INTEGER,
            participant_id INTEGER,
            status VARCHAR(24),
            redemption_code VARCHAR(16),
            created_at DATETIME,
            redeemed_at DATETIME
        );
        CREATE TABLE game_rounds (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            session_id INTEGER,
            game_type VARCHAR(32),
            status VARCHAR(24),
            summary_json TEXT,
            created_at DATETIME
        );
        """
    )
    conn.commit()
    conn.close()

    engine = create_wal_async_engine(db_path)
    try:
        await ensure_sqlite_schema_migrations(engine)

        # 验证已补齐 avatar_url 列
        check_conn = sqlite3.connect(db_path)
        cols = {
            row[1] for row in check_conn.execute("PRAGMA table_info(participants)").fetchall()
        }
        check_conn.close()
        assert "avatar_url" in cols

        # 验证旧快照（不含 avatar_url 字段）与新快照均可正常恢复
        factory = create_session_factory(engine)
        legacy_snapshot = tmp_path / "snapshot_legacy.json"
        legacy_snapshot.write_text(
            json.dumps(
                {
                    "sessions": [
                        {
                            "id": 1,
                            "title": "旧场次",
                            "scene_preset": "annual_party",
                            "join_mode": "open",
                            "entry_pin": None,
                            "expected_capacity": 100,
                            "allow_join": True,
                            "preferred_ip": None,
                        }
                    ],
                    "participants": [
                        {
                            "id": 1,
                            "session_id": 1,
                            "lucky_number": "NO.0001",
                            "display_name": "老用户",
                            "group_name": "默认分组",
                            "identifier_code": "",
                            "camp": "red",
                            "source": "applied",
                            "review_status": "approved",
                            "session_token": "tok-old",
                            "weight_bonus": 1.0,
                        }
                    ],
                    "prizes": [],
                    "wins": [],
                    "rounds": [],
                }
            ),
            encoding="utf-8",
        )
        async with factory() as session:
            await snapshot_repo.restore_from_snapshot(session, legacy_snapshot)
            saved_path = await snapshot_repo.save_snapshot(session, tmp_path / "snaps", "avatar")
            saved_data = json.loads(saved_path.read_text(encoding="utf-8"))
            assert saved_data["participants"][0]["avatar_url"] is None
    finally:
        await engine.dispose()


def test_participant_self_profile_update_and_stage_sync(tmp_path: Path) -> None:
    """验证移动端自助修改姓名/分组/头像、清空恢复默认头像、未登录拦截及关闭新入池后仍可换头像"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)
    jpg_bytes = b"\xff\xd8\xff\xe0\x00\x10JFIFself-update-avatar"

    with TestClient(app) as client:
        # 未入池直接修改应返回 401
        unauth_resp = client.patch(
            "/api/v1/participant/me",
            json={"display_name": "游客"},
        )
        assert unauth_resp.status_code == 401

        # 先正常入池（无头像）
        join_resp = client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "初始名字",
                "group_name": "产品部",
                "identifier_code": "P001",
            },
        )
        assert join_resp.status_code == 200
        original_lucky = join_resp.json()["participant"]["lucky_number"]

        # 关闭新成员入池通道后，已入池设备仍应允许上传头像与修改个人资料
        with TestClient(app) as admin_client:
            _bootstrap_admin(admin_client, settings.host_admin_token)
            close_resp = admin_client.put(
                "/api/v1/admin/session",
                json={
                    "title": "已关闭入池场次",
                    "scene_preset": "annual_party",
                    "join_mode": "open",
                    "expected_capacity": 100,
                    "allow_join": False,
                },
            )
            assert close_resp.status_code == 200

        upload_resp = client.post(
            "/api/v1/participant/avatar",
            files={"file": ("new_avatar.jpg", jpg_bytes, "image/jpeg")},
        )
        assert upload_resp.status_code == 200
        new_avatar_url = upload_resp.json()["url"]

        # 修改姓名、分组和头像
        patch_resp = client.patch(
            "/api/v1/participant/me",
            json={
                "display_name": "星河改名",
                "group_name": "视觉组",
                "avatar_url": new_avatar_url,
            },
        )
        assert patch_resp.status_code == 200
        updated = patch_resp.json()["participant"]
        assert updated["lucky_number"] == original_lucky
        assert updated["display_name"] == "星河改名"
        assert updated["group_name"] == "视觉组"
        assert updated["avatar_url"] == new_avatar_url

        # 大屏同步拿到最新头像与姓名
        stage_resp = client.get("/api/v1/stage/init")
        assert stage_resp.status_code == 200
        stage_person = stage_resp.json()["participants"][0]
        assert stage_person["display_name"] == "星河改名"
        assert stage_person["group_name"] == "视觉组"
        assert stage_person["avatar_url"] == new_avatar_url

        # 非法头像路径应被 400 拦截
        bad_patch = client.patch(
            "/api/v1/participant/me",
            json={"avatar_url": "https://evil.example/x.png"},
        )
        assert bad_patch.status_code == 400

        # 显式传 avatar_url: null 清空头像恢复默认头像
        reset_avatar = client.patch(
            "/api/v1/participant/me",
            json={"avatar_url": None},
        )
        assert reset_avatar.status_code == 200
        assert reset_avatar.json()["participant"]["avatar_url"] is None
        assert reset_avatar.json()["participant"]["display_name"] == "星河改名"

