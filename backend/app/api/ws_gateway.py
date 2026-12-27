import json
from typing import Any, Dict, Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.api.admin_router import HOST_COOKIE_NAME
from app.api.participant_router import PARTICIPANT_COOKIE_NAME
from app.core.logger import get_logger
from app.service import auth_service

logger = get_logger(__name__)
router = APIRouter(tags=["websocket"])


def _parse_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    """安全解析客户端 JSON 对象，畸形消息返回 None 以免单条非法帧断开长连接"""
    try:
        parsed = json.loads(raw_text)
    except json.JSONDecodeError:
        return None
    return parsed if isinstance(parsed, dict) else None


@router.websocket("/ws/stage")
async def stage_websocket(websocket: WebSocket) -> None:
    """大屏投影 15Hz 订阅通道"""
    hub = websocket.app.state.broadcast_hub
    await hub.register_stage(websocket)
    try:
        while True:
            raw_text = await websocket.receive_text()
            msg = _parse_json_object(raw_text)
            if msg and msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.unregister_stage(websocket)


@router.websocket("/ws/admin")
async def admin_websocket(websocket: WebSocket) -> None:
    """导播控制台管理通知通道（强制校验本机回环与 Host Cookie）"""
    settings = websocket.app.state.settings
    client_host = websocket.client.host if websocket.client else None
    host_token = websocket.cookies.get(HOST_COOKIE_NAME)
    try:
        auth_service.verify_host_admin(client_host, host_token, settings)
    except PermissionError:
        await websocket.close(code=1008)
        return

    hub = websocket.app.state.broadcast_hub
    await hub.register_admin(websocket)
    try:
        while True:
            raw_text = await websocket.receive_text()
            msg = _parse_json_object(raw_text)
            if msg and msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.unregister_admin(websocket)


@router.websocket("/ws/participant")
async def participant_websocket(websocket: WebSocket) -> None:
    """局域网手机端游戏交互手柄长连接通道"""
    cookie_token = websocket.cookies.get(PARTICIPANT_COOKIE_NAME)
    session_factory = websocket.app.state.session_factory
    async with session_factory() as db:
        person = await auth_service.resolve_participant_by_cookie(db, cookie_token)
        if person is None:
            await websocket.close(code=1008)
            return
        participant_id = person.id
        if person.review_status == "approved":
            websocket.app.state.game_engine.register_single_approved(person)

    hub = websocket.app.state.broadcast_hub
    engine = websocket.app.state.game_engine
    await hub.register_participant(participant_id, websocket)

    try:
        # NOTE: 首次同步帧置于 try 块内，防止瞬间断连导致注册表连接泄漏
        await websocket.send_json(engine.build_compact_mobile_frame())
        while True:
            raw_text = await websocket.receive_text()
            data = _parse_json_object(raw_text)
            if data is None:
                logger.debug("Ignored malformed JSON frame from participant %d", participant_id)
                continue

            msg_type = data.get("type")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
            elif msg_type == "quiz_answer":
                # NOTE: 保护客户端传入的非整型选项值，防止异常中断连接
                try:
                    option_index = int(data.get("option_index", -1))
                except (ValueError, TypeError):
                    continue
                engine.handle_quiz_answer(participant_id, option_index)
            elif msg_type == "tug_batch":
                # NOTE: 保护客户端传入的非整型连击增量，防止畸形报文崩掉连接
                try:
                    delta = int(data.get("delta", 0))
                except (ValueError, TypeError):
                    continue
                engine.handle_tug_batch(participant_id, delta)
            elif msg_type == "send_barrage":
                raw_content = data.get("content", "")
                if not isinstance(raw_content, str):
                    continue
                item = engine.handle_barrage(participant_id, raw_content)
                if item is not None:
                    await hub.broadcast_to_stage(
                        {"type": "new_barrage", "barrage": item.model_dump()}
                    )
            elif msg_type == "grab_bag":
                won = engine.handle_grab_lucky_bag(participant_id)
                await websocket.send_json(
                    {
                        "type": "bag_result",
                        "won": won,
                        "remaining": engine.remaining_lucky_bags,
                    }
                )
            elif msg_type == "cash_batch":
                # NOTE: 保护客户端传入的非整型数钞增量，防止畸形报文崩掉连接
                try:
                    delta = int(data.get("delta", 0))
                except (ValueError, TypeError):
                    continue
                engine.handle_cash_batch(participant_id, delta)
            elif msg_type == "majority_vote":
                # NOTE: 保护客户端传入的非整型多数派选项索引
                try:
                    option_index = int(data.get("option_index", -1))
                except (ValueError, TypeError):
                    continue
                engine.handle_majority_vote(participant_id, option_index)
            elif msg_type == "mosaic_guess":
                # NOTE: 保护客户端传入的非整型马赛克猜测索引
                try:
                    option_index = int(data.get("option_index", -1))
                except (ValueError, TypeError):
                    continue
                score = engine.handle_mosaic_guess(participant_id, option_index)
                if score is not None:
                    await websocket.send_json({"type": "mosaic_result", "score": score})
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        hub.unregister_participant(participant_id, websocket)
