import asyncio
import json
from typing import Any, Dict, Set
from fastapi import WebSocket

from app.core.logger import get_logger

logger = get_logger(__name__)


class AsymmetricBroadcastHub:
    """
    千人级局域网非对称广播抑制中心：
    - 大屏连接 (1~2 个本机窗口) 独享 15Hz 高刷完整状态与弹幕帧
    - 手机连接 (500~1000 个 Wi-Fi 终端) 仅在状态变更或 1Hz 心跳时接收单次预序列化极简字节流 (<64B)，
      并在中奖/抢福袋瞬间执行 O(1) 精准单播，砍掉 95% 无效局域网下行包
    """

    def __init__(self) -> None:
        self._stage_sockets: Set[WebSocket] = set()
        self._admin_sockets: Set[WebSocket] = set()
        self._participant_sockets: Dict[int, Set[WebSocket]] = {}

    @property
    def online_participant_ids(self) -> Set[int]:
        """当前保持活跃 WebSocket 连接的参与者 ID 集合"""
        return {pid for pid, conns in self._participant_sockets.items() if conns}

    async def register_stage(self, ws: WebSocket) -> None:
        """注册大屏连接"""
        await ws.accept()
        self._stage_sockets.add(ws)

    def unregister_stage(self, ws: WebSocket) -> None:
        """移除大屏连接"""
        self._stage_sockets.discard(ws)

    async def register_admin(self, ws: WebSocket) -> None:
        """注册控制台连接"""
        await ws.accept()
        self._admin_sockets.add(ws)

    def unregister_admin(self, ws: WebSocket) -> None:
        """移除控制台连接"""
        self._admin_sockets.discard(ws)

    async def register_participant(self, participant_id: int, ws: WebSocket) -> None:
        """注册参与者手机长连接"""
        await ws.accept()
        self._participant_sockets.setdefault(participant_id, set()).add(ws)

    def unregister_participant(self, participant_id: int, ws: WebSocket) -> None:
        """移除参与者手机连接（注意：仅移除在线态，绝不影响 SQLite 持久化入池抽奖资格）"""
        conns = self._participant_sockets.get(participant_id)
        if conns is not None:
            conns.discard(ws)
            if not conns:
                self._participant_sockets.pop(participant_id, None)

    async def broadcast_to_stage(self, payload: Dict[str, Any]) -> None:
        """向大屏推送高帧率渲染消息"""
        if not self._stage_sockets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await self._send_text_fanout(self._stage_sockets, raw_text)

    async def broadcast_to_admin(self, payload: Dict[str, Any]) -> None:
        """向导播控制台推送审核提醒与实时计数"""
        if not self._admin_sockets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await self._send_text_fanout(self._admin_sockets, raw_text)

    async def broadcast_compact_to_participants(self, compact_payload: Dict[str, Any]) -> None:
        """
        单次预序列化 JSON 字符串后扇出给全部在线手机，避免 1000 次重复 json.dumps CPU 开销
        """
        all_sockets = [
            ws for socket_set in self._participant_sockets.values() for ws in socket_set
        ]
        if not all_sockets:
            return
        pre_serialized = json.dumps(compact_payload, ensure_ascii=False, separators=(",", ":"))
        await asyncio.gather(
            *(self._safe_send_text(ws, pre_serialized) for ws in all_sockets),
            return_exceptions=True,
        )

    async def unicast_to_participant(self, participant_id: int, payload: Dict[str, Any]) -> None:
        """中奖或拆福袋结果精准单播给目标手机"""
        targets = list(self._participant_sockets.get(participant_id, ()))
        if not targets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await asyncio.gather(
            *(self._safe_send_text(ws, raw_text) for ws in targets),
            return_exceptions=True,
        )

    async def _send_text_fanout(self, sockets: Set[WebSocket], raw_text: str) -> None:
        """对指定连接集合执行并发文本扇出"""
        snapshot = list(sockets)
        await asyncio.gather(
            *(self._safe_send_text(ws, raw_text) for ws in snapshot),
            return_exceptions=True,
        )

    async def _safe_send_text(self, ws: WebSocket, raw_text: str) -> None:
        """安全发送单条文本帧，吞掉对端已断开产生的网络异常"""
        try:
            await ws.send_text(raw_text)
        except (RuntimeError, OSError) as exc:
            logger.debug("WebSocket send skipped for disconnected peer: %s", exc)
