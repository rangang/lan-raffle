import io
import os
from pathlib import Path
from typing import Any, Dict

from fastapi.testclient import TestClient
import openpyxl
import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.config import AppSettings
from app.main import create_app
from app.service.report_service import _sanitize_excel_cell

# NOTE: 最小合法 1x1 PNG 魔数字节与最小合法 MP3 ID3 头字节，用于媒体上传列表/删除测试
_MINIMAL_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89"
    b"\x00\x00\x00\nIDATx\x9cc`\x00\x00\x00\x02\x00\x01\xe2!\xbc3"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)
_MINIMAL_MP3_BYTES = b"ID3\x03\x00\x00\x00\x00\x00\x00" + b"\x00" * 32


def _build_settings(tmp_path: Path, name: str = "p1.db") -> AppSettings:
    """构建隔离的 P1 测试配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / name,
        snapshot_dir=tmp_path / "snapshots",
        media_dir=tmp_path / "media",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="p1-admin-secret-2026",
    )


def _bootstrap_admin(client: TestClient, token: str = "p1-admin-secret-2026") -> None:
    """完成导播控制台本机握手并写入 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"X-Bootstrap-Token": token},
    )
    assert resp.status_code == 200


def test_prize_patch_and_delete_crud_with_broadcasts(tmp_path: Path) -> None:
    """验证奖项编辑校验、已中奖奖项禁删、空奖项删除及大屏/控制台实时广播"""
    settings = _build_settings(tmp_path, "prize_crud.db")
    app = create_app(settings)

    with TestClient(app) as client:
        _bootstrap_admin(client)

        # 创建两个测试奖项与两名测试嘉宾
        p1 = client.post(
            "/api/v1/admin/prizes",
            json={"name": "一等奖", "reward_desc": "耳机", "total_quota": 3, "batch_size": 2},
        ).json()
        p2 = client.post(
            "/api/v1/admin/prizes",
            json={"name": "待删奖项", "reward_desc": "测试", "total_quota": 1, "batch_size": 1},
        ).json()

        for idx in range(3):
            add_resp = client.post(
                "/api/v1/admin/roster/add",
                json={"display_name": f"嘉宾{idx}", "identifier": f"ID-{idx:03d}"},
            )
            assert add_resp.status_code == 200

        # 非法 image_url（外链与路径穿越）必须拦截
        bad_url_resp = client.patch(
            f"/api/v1/admin/prizes/{p1['id']}",
            json={"image_url": "https://evil.example.com/x.png"},
        )
        assert bad_url_resp.status_code == 400

        traversal_resp = client.patch(
            f"/api/v1/admin/prizes/{p1['id']}",
            json={"image_url": "/media/../secret.png"},
        )
        assert traversal_resp.status_code == 400

        # batch_size > total_quota 必须拦截
        bad_batch_resp = client.patch(
            f"/api/v1/admin/prizes/{p1['id']}",
            json={"total_quota": 2, "batch_size": 3},
        )
        assert bad_batch_resp.status_code == 400

        # 建立大屏与控制台 WS 验证编辑与删除均广播 session_updated
        with (
            client.websocket_connect("/ws/stage") as stage_ws,
            client.websocket_connect("/ws/admin") as admin_ws,
        ):
            patch_resp = client.patch(
                f"/api/v1/admin/prizes/{p1['id']}",
                json={
                    "name": "特等奖升级版",
                    "reward_desc": "旗舰降噪耳机",
                    "total_quota": 4,
                    "batch_size": 2,
                    "image_url": "/media/prize_cover.png",
                    "visual_theme": "lucky_wheel",
                },
            )
            assert patch_resp.status_code == 200
            updated_prize = patch_resp.json()
            assert updated_prize["name"] == "特等奖升级版"
            assert updated_prize["image_url"] == "/media/prize_cover.png"
            assert updated_prize["visual_theme"] == "lucky_wheel"
            assert stage_ws.receive_json()["type"] == "session_updated"
            assert admin_ws.receive_json()["type"] == "session_updated"

            # 删除未产生中奖记录的 p2 应成功并广播 session_updated
            del_ok = client.delete(f"/api/v1/admin/prizes/{p2['id']}")
            assert del_ok.status_code == 200
            assert del_ok.json() == {"deleted": True, "prize_id": p2["id"]}
            assert stage_ws.receive_json()["type"] == "session_updated"
            assert admin_ws.receive_json()["type"] == "session_updated"

        # 抽中 2 人后，尝试将 total_quota 缩减至 1（小于 drawn_count=2）应返回 400
        draw_resp = client.post(
            "/api/v1/admin/raffle/draw",
            json={"prize_tier_id": p1["id"], "count": 2},
        )
        assert draw_resp.status_code == 200
        assert len(draw_resp.json()) == 2

        shrink_resp = client.patch(
            f"/api/v1/admin/prizes/{p1['id']}",
            json={"total_quota": 1, "batch_size": 1},
        )
        assert shrink_resp.status_code == 400

        # 已产生中奖记录的奖项不可直接删除
        del_blocked = client.delete(f"/api/v1/admin/prizes/{p1['id']}")
        assert del_blocked.status_code == 400
        assert "不可直接删除" in del_blocked.json()["detail"]

        # 不存在的奖项返回 404
        assert client.patch("/api/v1/admin/prizes/99999", json={"name": "不存在"}).status_code == 404
        assert client.delete("/api/v1/admin/prizes/99999").status_code == 404
        assert client.post("/api/v1/admin/prizes/99999/reset").status_code == 404


def test_reset_single_prize_and_all_raffle_wins(tmp_path: Path) -> None:
    """验证清空释放单个奖项与一键清空本场全部中奖记录、广播同步、可删可重抽及快照留存"""
    settings = _build_settings(tmp_path, "prize_reset.db")
    app = create_app(settings)

    with TestClient(app) as client:
        _bootstrap_admin(client)

        # 准备 2 个奖项与 4 名嘉宾
        p1 = client.post(
            "/api/v1/admin/prizes",
            json={"name": "一等奖", "reward_desc": "手表", "total_quota": 2, "batch_size": 2},
        ).json()
        p2 = client.post(
            "/api/v1/admin/prizes",
            json={"name": "二等奖", "reward_desc": "音箱", "total_quota": 2, "batch_size": 2},
        ).json()
        for idx in range(4):
            assert (
                client.post(
                    "/api/v1/admin/roster/add",
                    json={"display_name": f"观众{idx}", "identifier": f"RST-{idx:03d}"},
                ).status_code
                == 200
            )

        # 两个奖项各抽 2 人（全部抽满）
        assert (
            client.post("/api/v1/admin/raffle/draw", json={"prize_tier_id": p1["id"], "count": 2}).status_code
            == 200
        )
        assert (
            client.post("/api/v1/admin/raffle/draw", json={"prize_tier_id": p2["id"], "count": 2}).status_code
            == 200
        )

        # 1. 清空释放 p1：仅释放 p1，不影响 p2，且大屏收到 dismiss_spotlight
        with (
            client.websocket_connect("/ws/stage") as stage_ws,
            client.websocket_connect("/ws/admin") as admin_ws,
        ):
            reset_p1 = client.post(f"/api/v1/admin/prizes/{p1['id']}/reset")
            assert reset_p1.status_code == 200
            assert reset_p1.json() == {"reset": True, "prize_id": p1["id"], "cleared_count": 2}
            stage_msg = stage_ws.receive_json()
            assert stage_msg == {"type": "session_updated", "dismiss_spotlight": True}
            assert admin_ws.receive_json() == {"type": "session_updated"}

        dashboard = client.get("/api/v1/admin/dashboard").json()
        prizes_map = {item["id"]: item for item in dashboard["prizes"]}
        assert prizes_map[p1["id"]]["drawn_count"] == 0
        assert prizes_map[p2["id"]]["drawn_count"] == 2
        assert len(dashboard["winners"]) == 2
        assert any("before_reset_prize_" in s for s in dashboard["snapshots"])

        # p1 释放后可重新抽中 2 人
        redraw_p1 = client.post(
            "/api/v1/admin/raffle/draw",
            json={"prize_tier_id": p1["id"], "count": 2},
        )
        assert redraw_p1.status_code == 200
        assert len(redraw_p1.json()) == 2

        # 2. 一键清空本场全部中奖记录，释放所有奖项并保留名单与奖项配置
        reset_all = client.post("/api/v1/admin/raffle/reset")
        assert reset_all.status_code == 200
        assert reset_all.json() == {"reset": True, "cleared_count": 4}

        dashboard_after = client.get("/api/v1/admin/dashboard").json()
        assert len(dashboard_after["winners"]) == 0
        assert len(dashboard_after["roster"]) == 4
        assert len(dashboard_after["prizes"]) == 2
        assert all(item["drawn_count"] == 0 for item in dashboard_after["prizes"])
        assert any("before_reset_raffle" in s for s in dashboard_after["snapshots"])

        # 清空释放后，之前已抽过奖的 p1 现在可以直接删除
        del_p1 = client.delete(f"/api/v1/admin/prizes/{p1['id']}")
        assert del_p1.status_code == 200
        assert del_p1.json() == {"deleted": True, "prize_id": p1["id"]}


def test_roster_manual_add_edit_delete_and_ws_kick(tmp_path: Path) -> None:
    """验证名单手动新增、敏感词与防重、编辑、有中奖禁删、弃权后可删及踢出断连 WS"""
    settings = _build_settings(tmp_path, "roster_crud.db")
    app = create_app(settings)

    with TestClient(app) as client:
        _bootstrap_admin(client)

        # 配置自定义敏感词以测试新增与编辑过滤
        cfg_resp = client.put(
            "/api/v1/admin/custom-config",
            json={"custom_blocked_words": ["违禁昵称"]},
        )
        assert cfg_resp.status_code == 200

        # 敏感词拦截
        bad_add = client.post(
            "/api/v1/admin/roster/add",
            json={"display_name": "我是违禁昵称", "identifier": "VIP-001"},
        )
        assert bad_add.status_code == 400

        # 正常手动新增
        add1 = client.post(
            "/api/v1/admin/roster/add",
            json={
                "display_name": "张明",
                "identifier": "VIP-001",
                "group_name": "特邀嘉宾",
                "camp": "blue",
                "weight_bonus": 2.5,
            },
        )
        assert add1.status_code == 200
        g1 = add1.json()
        assert g1["source"] == "manual"
        assert g1["review_status"] == "approved"
        assert g1["lucky_number"].startswith("NO.")
        assert g1["camp"] == "blue"
        assert g1["weight_bonus"] == pytest.approx(2.5)
        assert g1["raw_identifier"] == "VIP-001"

        # 相同 identifier 重复新增必须被拦截
        dup_add = client.post(
            "/api/v1/admin/roster/add",
            json={"display_name": "李华", "identifier": "VIP-001"},
        )
        assert dup_add.status_code == 400

        # 编辑嘉宾信息
        edit_resp = client.patch(
            f"/api/v1/admin/roster/{g1['id']}",
            json={"display_name": "张明VIP", "group_name": "核心嘉宾", "camp": "red", "weight_bonus": 3.5},
        )
        assert edit_resp.status_code == 200
        edited = edit_resp.json()
        assert edited["display_name"] == "张明VIP"
        assert edited["group_name"] == "核心嘉宾"
        assert edited["camp"] == "red"
        assert edited["weight_bonus"] == pytest.approx(3.5)

        # 编辑含敏感词应被拒绝
        bad_edit = client.patch(
            f"/api/v1/admin/roster/{g1['id']}",
            json={"display_name": "违禁昵称2"},
        )
        assert bad_edit.status_code == 400

        # 手机端扫码入池并建立活跃 WS 连接，测试被踢出时主动以 4403 断连
        with TestClient(app) as mobile_client:
            join_resp = mobile_client.post(
                "/api/v1/participant/apply",
                json={"display_name": "在线观众A", "group_name": "观众席", "identifier_code": "M-1001"},
            )
            assert join_resp.status_code == 200
            mobile_pid = join_resp.json()["participant"]["id"]

            with mobile_client.websocket_connect("/ws/participant") as mobile_ws:
                # 读取首帧同步消息确认连接就绪
                init_frame = mobile_ws.receive_json()
                assert "t" in init_frame

                del_resp = client.delete(f"/api/v1/admin/roster/{mobile_pid}")
                assert del_resp.status_code == 200
                assert del_resp.json() == {"deleted": True, "participant_id": mobile_pid}

                with pytest.raises(WebSocketDisconnect) as exc_info:
                    mobile_ws.receive_json()
                assert exc_info.value.code == 4403

        # 验证已中奖嘉宾禁止直接删除；弃权后可安全删除（含清理 forfeited 记录）
        add2 = client.post(
            "/api/v1/admin/roster/add",
            json={"display_name": "候补嘉宾B", "identifier": "VIP-002"},
        )
        assert add2.status_code == 200

        prize = client.post(
            "/api/v1/admin/prizes",
            json={"name": "幸运奖", "reward_desc": "礼盒", "total_quota": 1, "batch_size": 1},
        ).json()
        draw_res = client.post(
            "/api/v1/admin/raffle/draw",
            json={"prize_tier_id": prize["id"], "count": 1},
        ).json()
        winner_pid = draw_res[0]["participant_id"]
        win_record_id = draw_res[0]["win_record_id"]

        blocked_del = client.delete(f"/api/v1/admin/roster/{winner_pid}")
        assert blocked_del.status_code == 400
        assert "已有中奖记录" in blocked_del.json()["detail"]

        # 弃权补抽后，原中奖者仅剩 forfeited 记录，应可被正常删除
        forfeit_resp = client.post(
            "/api/v1/admin/raffle/forfeit-redraw",
            json={"win_record_id": win_record_id},
        )
        assert forfeit_resp.status_code == 200

        del_after_forfeit = client.delete(f"/api/v1/admin/roster/{winner_pid}")
        assert del_after_forfeit.status_code == 200
        assert del_after_forfeit.json() == {"deleted": True, "participant_id": winner_pid}


def test_media_list_and_delete_with_path_safety(tmp_path: Path) -> None:
    """验证已上传媒体按修改时间倒序返回、正常删除、不存在返回 404 及路径穿越拦截"""
    settings = _build_settings(tmp_path, "media_crud.db")
    app = create_app(settings)

    with TestClient(app) as client:
        _bootstrap_admin(client)

        img_resp = client.post(
            "/api/v1/admin/media/upload",
            data={"category": "image"},
            files={"file": ("banner.png", _MINIMAL_PNG_BYTES, "image/png")},
        )
        assert img_resp.status_code == 200
        img_name = img_resp.json()["filename"]

        audio_resp = client.post(
            "/api/v1/admin/media/upload",
            data={"category": "audio"},
            files={"file": ("bgm.mp3", _MINIMAL_MP3_BYTES, "audio/mpeg")},
        )
        assert audio_resp.status_code == 200
        audio_name = audio_resp.json()["filename"]

        # 显式拉开 mtime 确保音频文件更新于图片文件，验证倒序排列确定性
        img_path = settings.resolved_media_dir / img_name
        audio_path = settings.resolved_media_dir / audio_name
        os.utime(img_path, (1_700_000_000, 1_700_000_000))
        os.utime(audio_path, (1_700_000_100, 1_700_000_100))

        list_resp = client.get("/api/v1/admin/media/list")
        assert list_resp.status_code == 200
        items = list_resp.json()["items"]
        assert len(items) == 2
        assert items[0]["filename"] == audio_name
        assert items[0]["category"] == "audio"
        assert items[0]["url"] == f"/media/{audio_name}"
        assert items[0]["size_bytes"] == len(_MINIMAL_MP3_BYTES)
        assert items[1]["filename"] == img_name
        assert items[1]["category"] == "image"

        # 正常删除图片
        del_resp = client.delete(f"/api/v1/admin/media/{img_name}")
        assert del_resp.status_code == 200
        assert del_resp.json() == {"deleted": True, "filename": img_name}
        assert not img_path.exists()

        # 重复删除不存在文件返回 404
        assert client.delete(f"/api/v1/admin/media/{img_name}").status_code == 404

        # 非法文件名（含 .. 或特殊字符）返回 400
        assert client.delete("/api/v1/admin/media/..evil.png").status_code == 400
        assert client.delete("/api/v1/admin/media/.hidden").status_code == 400


def test_realtime_ws_forfeit_notification_and_review_reject_disconnect(tmp_path: Path) -> None:
    """验证弃权补抽向原中奖者单播 ticket_forfeited，以及审核驳回主动断开 WS"""
    settings = _build_settings(tmp_path, "ws_notify.db")
    app = create_app(settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin(admin_client)

        # 1. 验证弃权补抽通知闭环
        with TestClient(app) as user_a_client, TestClient(app) as user_b_client:
            a_resp = user_a_client.post(
                "/api/v1/participant/apply",
                json={"display_name": "中奖者甲", "group_name": "一组", "identifier_code": "U-A"},
            )
            b_resp = user_b_client.post(
                "/api/v1/participant/apply",
                json={"display_name": "候补者乙", "group_name": "一组", "identifier_code": "U-B"},
            )
            assert a_resp.status_code == 200 and b_resp.status_code == 200
            pid_a = a_resp.json()["participant"]["id"]
            pid_b = b_resp.json()["participant"]["id"]

            prize = admin_client.post(
                "/api/v1/admin/prizes",
                json={"name": "现场大奖", "reward_desc": "平板", "total_quota": 1, "batch_size": 1},
            ).json()

            with (
                user_a_client.websocket_connect("/ws/participant") as ws_a,
                user_b_client.websocket_connect("/ws/participant") as ws_b,
            ):
                ws_a.receive_json()
                ws_b.receive_json()

                # 限定白名单先抽中用户甲，确保测试确定性
                draw = admin_client.post(
                    "/api/v1/admin/raffle/draw",
                    json={
                        "prize_tier_id": prize["id"],
                        "count": 1,
                        "candidate_participant_ids": [pid_a],
                    },
                ).json()
                win_record_id = draw[0]["win_record_id"]
                assert ws_a.receive_json()["type"] == "personal_win"

                # 导播对甲执行缺席弃权补抽，甲应收到 ticket_forfeited，乙应收到 personal_win
                forfeit_resp = admin_client.post(
                    "/api/v1/admin/raffle/forfeit-redraw",
                    json={"win_record_id": win_record_id},
                )
                assert forfeit_resp.status_code == 200
                assert forfeit_resp.json()["participant_id"] == pid_b

                forfeited_msg: Dict[str, Any] = ws_a.receive_json()
                assert forfeited_msg == {
                    "type": "ticket_forfeited",
                    "win_record_id": win_record_id,
                }
                replacement_msg: Dict[str, Any] = ws_b.receive_json()
                assert replacement_msg["type"] == "personal_win"

        # 2. 验证审核驳回后主动以 4403 断开目标用户 WS
        mode_resp = admin_client.put(
            "/api/v1/admin/session",
            json={"title": "审核驳回测试场次", "join_mode": "manual_review"},
        )
        assert mode_resp.status_code == 200

        with TestClient(app) as pending_client:
            pending_resp = pending_client.post(
                "/api/v1/participant/apply",
                json={"display_name": "待审嘉宾", "group_name": "外场", "identifier_code": "U-PEND"},
            )
            assert pending_resp.status_code == 200
            pending_pid = pending_resp.json()["participant"]["id"]

            with pending_client.websocket_connect("/ws/participant") as pending_ws:
                pending_ws.receive_json()

                reject_resp = admin_client.post(
                    "/api/v1/admin/roster/review",
                    json={"participant_ids": [pending_pid], "approve": False},
                )
                assert reject_resp.status_code == 200

                review_msg = pending_ws.receive_json()
                assert review_msg == {"type": "review_result", "approved": False}

                with pytest.raises(WebSocketDisconnect) as exc_info:
                    pending_ws.receive_json()
                assert exc_info.value.code == 4403


def test_excel_export_formula_injection_sanitization(tmp_path: Path) -> None:
    """验证 Excel 复盘报表对所有危险公式前缀单元格执行单引号转义防护"""
    # 单元测试覆盖全部 6 种危险前导字符及正常类型
    assert _sanitize_excel_cell("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
    assert _sanitize_excel_cell("+1+1") == "'+1+1"
    assert _sanitize_excel_cell("-2+3") == "'-2+3"
    assert _sanitize_excel_cell("@SUM(A1:A2)") == "'@SUM(A1:A2)"
    assert _sanitize_excel_cell("\t=1+1") == "'\t=1+1"
    assert _sanitize_excel_cell("\r=1+1") == "'\r=1+1"
    assert _sanitize_excel_cell("普通嘉宾") == "普通嘉宾"
    assert _sanitize_excel_cell(42) == 42

    settings = _build_settings(tmp_path, "excel_safety.db")
    app = create_app(settings)

    with TestClient(app) as client:
        _bootstrap_admin(client)

        # 写入包含公式注入特征的场次标题、嘉宾姓名/分组与奖项名称
        assert (
            client.put(
                "/api/v1/admin/session",
                json={"title": "=HYPERLINK(\"http://evil\",\"Click\")"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/admin/roster/add",
                json={"display_name": "=SUM(1,2)", "group_name": "+研发部", "identifier": "SAFE-1"},
            ).status_code
            == 200
        )
        assert (
            client.post(
                "/api/v1/admin/roster/add",
                json={"display_name": "@admin", "group_name": "-外联组", "identifier": "SAFE-2"},
            ).status_code
            == 200
        )
        prize = client.post(
            "/api/v1/admin/prizes",
            json={"name": "=1+1奖项", "reward_desc": "+奖品描述", "total_quota": 1, "batch_size": 1},
        ).json()
        assert (
            client.post(
                "/api/v1/admin/raffle/draw",
                json={"prize_tier_id": prize["id"], "count": 1},
            ).status_code
            == 200
        )

        export_resp = client.get("/api/v1/admin/reports/export")
        assert export_resp.status_code == 200

        wb = openpyxl.load_workbook(io.BytesIO(export_resp.content), data_only=False)
        overview_rows = list(wb["活动总览"].iter_rows(values_only=True))
        assert overview_rows[1][1] == "'=HYPERLINK(\"http://evil\",\"Click\")"

        roster_rows = list(wb["参与者名单"].iter_rows(values_only=True))[1:]
        roster_names = [row[1] for row in roster_rows]
        roster_groups = [row[2] for row in roster_rows]
        assert "'=SUM(1,2)" in roster_names
        assert "'@admin" in roster_names
        assert "'+研发部" in roster_groups
        assert "'-外联组" in roster_groups

        winner_rows = list(wb["中奖与核销明细"].iter_rows(values_only=True))[1:]
        assert len(winner_rows) == 1
        assert winner_rows[0][1] == "'=1+1奖项"
        assert winner_rows[0][2] == "'+奖品描述"
        wb.close()
