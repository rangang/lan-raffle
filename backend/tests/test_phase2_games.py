import json
from pathlib import Path
import time
from fastapi.testclient import TestClient

from app.core.config import AppSettings
from app.main import create_app


def _create_phase2_app(tmp_path: Path):
    """创建隔离测试环境的 FastAPI 应用实例"""
    settings = AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "phase2.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="phase2-admin-secret",
    )
    return create_app(custom_settings=settings)


def _bootstrap_admin(client: TestClient) -> None:
    """本机握手获取导播端 HttpOnly Cookie"""
    resp = client.post(
        "/api/v1/admin/bootstrap-cookie",
        headers={"X-Bootstrap-Token": "phase2-admin-secret"},
    )
    assert resp.status_code == 200


def _apply_participant(app, display_name: str, group_name: str, phone: str) -> tuple[TestClient, int]:
    """创建独立参与者客户端并报名入池"""
    p_client = TestClient(app)
    resp = p_client.post(
        "/api/v1/participant/apply",
        json={
            "display_name": display_name,
            "group_name": group_name,
            "identifier_code": phone,
        },
    )
    assert resp.status_code == 200
    pid = resp.json()["participant"]["id"]
    return p_client, pid


def test_cash_rush_qualify_and_finals_restriction(tmp_path: Path) -> None:
    """验证疯狂数钞票初赛晋级 qualify_top_n=1、防作弊截断与决赛仅晋级者可计分"""
    app = _create_phase2_app(tmp_path)

    with TestClient(app) as admin:
        _bootstrap_admin(admin)
        p1_client, p1_id = _apply_participant(app, "数钱王者", "财务部", "13800001001")
        p2_client, _p2_id = _apply_participant(app, "手速新秀", "产品部", "13800001002")

        # 初赛开始
        start_resp = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "cash_start", "cash_finals_only": False},
        )
        assert start_resp.status_code == 200
        assert start_resp.json()["active_game"] == "cash_rush"
        assert start_resp.json()["phase"] == "running"
        assert start_resp.json()["cash_is_finals"] is False

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2:
            init1 = ws1.receive_json()
            assert init1["t"] == "sync"
            assert init1["g"] == "cash_rush"
            assert init1["cf"] == 0
            assert init1["rid"] >= 1
            assert len(json.dumps(init1, separators=(",", ":")).encode("utf-8")) < 128
            assert ws2.receive_json()["t"] == "sync"

            # 非法增量应忽略，超出单包上限 25 应截断为 25
            ws1.send_json({"type": "cash_batch", "delta": "bad"})
            ws1.send_json({"type": "cash_batch", "delta": 0})
            ws1.send_json({"type": "cash_batch", "delta": -10})
            ws1.send_json({"type": "cash_batch", "delta": 99})  # 截断为 25
            ws2.send_json({"type": "cash_batch", "delta": 12})

            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"
            ws2.send_json({"type": "ping"})
            assert ws2.receive_json()["type"] == "pong"

        # 初赛结算，仅前 1 名晋级
        finish_resp = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "cash_finish", "qualify_top_n": 1},
        )
        assert finish_resp.status_code == 200
        finish_data = finish_resp.json()
        assert finish_data["phase"] == "finished"
        assert finish_data["cash_total"] == 37
        assert finish_data["cash_finalist_ids"] == [p1_id]
        assert finish_data["cash_top10"][0]["participant_id"] == p1_id
        assert finish_data["cash_top10"][0]["score"] == 25

        # 决赛开始：仅允许上一轮晋级者计分
        finals_start = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "cash_start", "cash_finals_only": True},
        )
        assert finals_start.status_code == 200
        assert finals_start.json()["cash_is_finals"] is True
        assert finals_start.json()["cash_total"] == 0

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2:
            init1 = ws1.receive_json()
            assert init1["cf"] == 1
            assert ws2.receive_json()["t"] == "sync"

            # 晋级者 p1 计分有效，未晋级者 p2 计分被拒绝
            ws1.send_json({"type": "cash_batch", "delta": 15})
            ws2.send_json({"type": "cash_batch", "delta": 20})

            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"
            ws2.send_json({"type": "ping"})
            assert ws2.receive_json()["type"] == "pong"

        finals_finish = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "cash_finish", "qualify_top_n": 1},
        )
        assert finals_finish.status_code == 200
        finals_data = finals_finish.json()
        assert finals_data["cash_total"] == 15
        assert len(finals_data["cash_top10"]) == 1
        assert finals_data["cash_top10"][0]["participant_id"] == p1_id
        assert finals_data["cash_top10"][0]["score"] == 15


def test_majority_vote_scoring_and_outlier_capture(tmp_path: Path) -> None:
    """验证心有灵犀多数派积分累计与最低票全场显眼包捕捉"""
    app = _create_phase2_app(tmp_path)

    with TestClient(app) as admin:
        _bootstrap_admin(admin)
        p1_client, p1_id = _apply_participant(app, "默契甲", "研发组", "13800002001")
        p2_client, p2_id = _apply_participant(app, "默契乙", "研发组", "13800002002")
        p3_client, _p3_id = _apply_participant(app, "显眼包丙", "设计组", "13800002003")

        push_resp = admin.post(
            "/api/v1/admin/game/command",
            json={
                "action": "majority_push_topic",
                "majority_topic": {
                    "prompt": "年会庆功宴最想吃哪道硬菜？",
                    "options": ["波士顿龙虾", "战斧牛排", "麻辣小龙虾"],
                },
            },
        )
        assert push_resp.status_code == 200
        assert push_resp.json()["active_game"] == "majority_vote"
        assert push_resp.json()["phase"] == "voting"

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2, p3_client.websocket_connect("/ws/participant") as ws3:
            init1 = ws1.receive_json()
            assert init1["g"] == "majority_vote"
            assert init1["oc"] == 3
            assert ws2.receive_json()["t"] == "sync"
            assert ws3.receive_json()["t"] == "sync"

            # p1、p2 投 0；p3 投 2（选项 1 为 0 票）；重复投票和畸形输入应被忽略
            ws1.send_json({"type": "majority_vote", "option_index": "bad"})
            ws1.send_json({"type": "majority_vote", "option_index": 0})
            ws1.send_json({"type": "majority_vote", "option_index": 2})  # 重复提交无效
            ws2.send_json({"type": "majority_vote", "option_index": 0})
            ws3.send_json({"type": "majority_vote", "option_index": 2})

            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"
            ws2.send_json({"type": "ping"})
            assert ws2.receive_json()["type"] == "pong"
            ws3.send_json({"type": "ping"})
            assert ws3.receive_json()["type"] == "pong"

        reveal_resp = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "majority_reveal"},
        )
        assert reveal_resp.status_code == 200
        data = reveal_resp.json()
        assert data["phase"] == "revealed"
        assert data["majority_winning_option"] == 0
        assert data["majority_counts"]["0"] == 2
        assert data["majority_counts"]["2"] == 1
        assert data["majority_outlier_option"] == 2
        assert data["majority_outlier_name"] == "显眼包丙"

        top_ids = {entry["participant_id"]: entry["score"] for entry in data["majority_top5"]}
        assert top_ids == {p1_id: 1, p2_id: 1}


def test_mosaic_reveal_authoritative_timing_and_scoring(tmp_path: Path) -> None:
    """验证马赛克大揭秘服务端权威计时先答得分高于后答得分与答错 0 分"""
    app = _create_phase2_app(tmp_path)

    with TestClient(app) as admin:
        _bootstrap_admin(admin)
        p1_client, p1_id = _apply_participant(app, "鹰眼一号", "技术部", "13800003001")
        p2_client, p2_id = _apply_participant(app, "稳健二号", "市场部", "13800003002")
        p3_client, _p3_id = _apply_participant(app, "盲猜三号", "运营部", "13800003003")

        start_resp = admin.post(
            "/api/v1/admin/game/command",
            json={
                "action": "mosaic_start",
                "mosaic_puzzle": {
                    "prompt": "猜猜大屏上是什么？",
                    "puzzle_key": "rocket",
                    "options": ["咖啡杯", "冲天火箭", "电吉他"],
                    "correct_index": 1,
                    "duration_sec": 5,
                },
            },
        )
        assert start_resp.status_code == 200
        assert start_resp.json()["active_game"] == "mosaic_reveal"
        assert start_resp.json()["phase"] == "guessing"
        assert start_resp.json()["mosaic_puzzle_key"] == "rocket"

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2, p3_client.websocket_connect("/ws/participant") as ws3:
            init1 = ws1.receive_json()
            assert init1["g"] == "mosaic_reveal"
            assert init1["oc"] == 3
            assert ws2.receive_json()["t"] == "sync"
            assert ws3.receive_json()["t"] == "sync"

            # p1 率先答对
            ws1.send_json({"type": "mosaic_guess", "option_index": "oops"})
            ws1.send_json({"type": "mosaic_guess", "option_index": 1})
            res1 = ws1.receive_json()
            assert res1["type"] == "mosaic_result"
            score1 = res1["score"]
            assert score1 >= 100

            # 等待 150ms 后 p2 答对，服务端权威计时应使 score1 > score2 >= 100
            time.sleep(0.15)
            ws2.send_json({"type": "mosaic_guess", "option_index": 1})
            res2 = ws2.receive_json()
            assert res2["type"] == "mosaic_result"
            score2 = res2["score"]
            assert score1 > score2 >= 100

            # p3 答错得 0 分，再次作答无效
            ws3.send_json({"type": "mosaic_guess", "option_index": 0})
            res3 = ws3.receive_json()
            assert res3["type"] == "mosaic_result"
            assert res3["score"] == 0

            # p3 再次提交正确答案应被忽略（仅首次作答有效），随后 ping 正常返回 pong
            ws3.send_json({"type": "mosaic_guess", "option_index": 1})
            ws3.send_json({"type": "ping"})
            assert ws3.receive_json()["type"] == "pong"

        reveal_resp = admin.post(
            "/api/v1/admin/game/command",
            json={"action": "mosaic_reveal_answer"},
        )
        assert reveal_resp.status_code == 200
        data = reveal_resp.json()
        assert data["phase"] == "revealed"
        assert data["mosaic_revealed_answer"] == 1
        assert data["mosaic_progress"] == 1.0
        assert len(data["mosaic_top5"]) == 2
        assert data["mosaic_top5"][0]["participant_id"] == p1_id
        assert data["mosaic_top5"][0]["score"] == score1
        assert data["mosaic_top5"][1]["participant_id"] == p2_id
        assert data["mosaic_top5"][1]["score"] == score2
