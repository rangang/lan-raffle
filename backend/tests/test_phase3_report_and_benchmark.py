import io
from pathlib import Path

import openpyxl
from fastapi.testclient import TestClient

from app.core.config import AppSettings
from app.main import create_app


def _build_test_settings(tmp_path: Path) -> AppSettings:
    """构建第三阶段报表导出与压测测试专用隔离配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "phase3_report_bench.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="phase3-admin-secret-2026",
    )


def _bootstrap_admin_client(client: TestClient, token: str) -> None:
    """模拟本机导播控制台握手换取 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"x-bootstrap-token": token},
    )
    assert resp.status_code == 200
    assert resp.json() == {"authenticated": True}


def test_report_export_and_benchmark_require_admin_auth(tmp_path: Path) -> None:
    """验证未鉴权访问 Excel 复盘导出与千人虚拟压测接口均返回 HTTP 403"""
    app = create_app(custom_settings=_build_test_settings(tmp_path))

    with TestClient(app) as client:
        export_resp = client.get("/api/v1/admin/reports/export")
        assert export_resp.status_code == 403

        bench_resp = client.post(
            "/api/v1/admin/system/benchmark",
            json={"virtual_users": 100, "rounds_per_user": 2},
        )
        assert bench_resp.status_code == 403


def test_export_session_report_xlsx_contains_four_sheets_and_real_data(tmp_path: Path) -> None:
    """验证鉴权后导出的 Excel 复盘报表可被 openpyxl 解析，且包含 4 个完整 Sheet 与真实业务数据"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        # 1. 准备 2 名真实报名参与者
        p1_client = TestClient(app)
        p1_resp = p1_client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "张小美",
                "group_name": "研发一部",
                "identifier_code": "13800138001",
            },
        )
        assert p1_resp.status_code == 200

        p2_client = TestClient(app)
        p2_resp = p2_client.post(
            "/api/v1/participant/apply",
            json={
                "display_name": "李大壮",
                "group_name": "市场二部",
                "identifier_code": "13900139002",
            },
        )
        assert p2_resp.status_code == 200

        # 2. 创建奖项并抽取 1 名中奖者，再完成核销
        prize_resp = admin_client.post(
            "/api/v1/admin/prizes",
            json={
                "name": "特等奖",
                "reward_desc": "MacBook Pro 14",
                "total_quota": 1,
                "batch_size": 1,
            },
        )
        assert prize_resp.status_code == 200
        prize_id = prize_resp.json()["id"]

        draw_resp = admin_client.post(
            "/api/v1/admin/raffle/draw",
            json={"prize_tier_id": prize_id, "count": 1},
        )
        assert draw_resp.status_code == 200
        winners = draw_resp.json()
        assert len(winners) == 1
        redemption_code = winners[0]["redemption_code"]
        winner_name = winners[0]["display_name"]

        redeem_resp = admin_client.post(
            "/api/v1/admin/raffle/redeem",
            json={"redemption_code": redemption_code},
        )
        assert redeem_resp.status_code == 200

        # 3. 执行一轮拔河并结束归档，写入互动游戏复盘记录
        start_resp = admin_client.post(
            "/api/v1/admin/game/command",
            json={"action": "tug_start"},
        )
        assert start_resp.status_code == 200
        finish_resp = admin_client.post(
            "/api/v1/admin/game/command",
            json={"action": "tug_finish"},
        )
        assert finish_resp.status_code == 200

        # 4. 导出 Excel 复盘报表并校验内容
        export_resp = admin_client.get("/api/v1/admin/reports/export")
        assert export_resp.status_code == 200
        assert (
            export_resp.headers["content-type"]
            == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
        assert "lan_raffle_report.xlsx" in export_resp.headers.get("content-disposition", "")

        workbook = openpyxl.load_workbook(io.BytesIO(export_resp.content))
        assert workbook.sheetnames == [
            "活动总览",
            "中奖与核销明细",
            "参与者名单",
            "互动游戏复盘",
        ]

        # 校验「活动总览」关键汇总指标
        overview_sheet = workbook["活动总览"]
        overview_map = {
            row[0]: row[1]
            for row in overview_sheet.iter_rows(min_row=2, values_only=True)
            if row and row[0] is not None
        }
        assert overview_map["总名单数"] == 2
        assert overview_map["已入池数"] == 2
        assert overview_map["待审数"] == 0
        assert overview_map["中奖总数"] == 1
        assert overview_map["已核销数"] == 1
        assert overview_map["缺席作废数"] == 0
        assert overview_map["游戏回合数"] == 1

        # 校验「中奖与核销明细」包含真实中奖记录与核销码
        winners_sheet = workbook["中奖与核销明细"]
        winner_rows = list(winners_sheet.iter_rows(min_row=2, values_only=True))
        assert len(winner_rows) == 1
        assert winner_rows[0][1] == "特等奖"
        assert winner_rows[0][2] == "MacBook Pro 14"
        assert winner_rows[0][3] == winner_name
        assert winner_rows[0][6] == "redeemed"
        assert winner_rows[0][7] == redemption_code

        # 校验「参与者名单」包含全部报名者且标识码已脱敏
        roster_sheet = workbook["参与者名单"]
        roster_rows = list(roster_sheet.iter_rows(min_row=2, values_only=True))
        assert len(roster_rows) == 2
        names_in_sheet = {row[1] for row in roster_rows}
        assert names_in_sheet == {"张小美", "李大壮"}
        identifiers_in_sheet = {row[3] for row in roster_rows}
        assert "13800138001" not in identifiers_in_sheet
        assert "13900139002" not in identifiers_in_sheet

        # 校验「互动游戏复盘」包含已归档的拔河回合
        games_sheet = workbook["互动游戏复盘"]
        game_rows = list(games_sheet.iter_rows(min_row=2, values_only=True))
        assert len(game_rows) == 1
        assert game_rows[0][1] == "tug_of_war"
        assert game_rows[0][2] == "finished"


def test_virtual_audience_benchmark_isolated_from_real_session(tmp_path: Path) -> None:
    """验证 500 虚拟观众协程压测返回有效吞吐/内存指标，且完全不污染真实活动名单与游戏状态"""
    settings = _build_test_settings(tmp_path)
    app = create_app(custom_settings=settings)

    with TestClient(app) as admin_client:
        _bootstrap_admin_client(admin_client, settings.host_admin_token)

        # 压测前获取真实看板基线
        before_dashboard = admin_client.get("/api/v1/admin/dashboard")
        assert before_dashboard.status_code == 200
        before_data = before_dashboard.json()
        assert len(before_data["roster"]) == 0
        assert before_data["game"]["active_game"] == "idle"
        assert before_data["game"]["red_score"] == 0
        assert before_data["game"]["cash_total"] == 0

        # 执行 500 人 x 2 轮 = 1000 条消息的内存协程沙箱压测
        bench_resp = admin_client.post(
            "/api/v1/admin/system/benchmark",
            json={"virtual_users": 500, "rounds_per_user": 2},
        )
        assert bench_resp.status_code == 200
        report = bench_resp.json()
        assert report["virtual_users"] == 500
        assert report["total_messages"] == 1000
        assert report["duration_ms"] > 0
        assert report["throughput_msg_per_sec"] > 0
        assert report["p95_latency_ms"] >= 0
        assert report["rss_memory_mb"] > 0
        assert report["fd_soft_limit"] > 0
        assert isinstance(report["passed"], bool)
        assert isinstance(report["notes"], list) and len(report["notes"]) > 0

        # 压测后真实看板状态必须丝毫未受污染
        after_dashboard = admin_client.get("/api/v1/admin/dashboard")
        assert after_dashboard.status_code == 200
        after_data = after_dashboard.json()
        assert len(after_data["roster"]) == 0
        assert after_data["game"]["active_game"] == "idle"
        assert after_data["game"]["red_score"] == 0
        assert after_data["game"]["blue_score"] == 0
        assert after_data["game"]["cash_total"] == 0
