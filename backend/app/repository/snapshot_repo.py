import json
import os
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import EventSession, GameRound, Participant, PrizeTier, WinRecord

REQUIRED_SNAPSHOT_KEYS = ("sessions", "participants", "prizes", "wins", "rounds")


def _format_optional_dt(value: Optional[datetime]) -> Optional[str]:
    """将可选 datetime 对象格式化为 ISO 8601 字符串"""
    if value is None:
        return None
    return value.isoformat()


def _parse_optional_dt(value: Any) -> Optional[datetime]:
    """将快照中的 ISO 8601 时间字符串反序列化为 datetime 对象"""
    if value is None:
        return None
    if isinstance(value, str):
        return datetime.fromisoformat(value)
    raise ValueError(f"Invalid datetime value in snapshot: {value!r}")


def _with_parsed_timestamps(
    record: Dict[str, Any],
    *,
    has_redeemed_at: bool = False,
) -> Dict[str, Any]:
    """复制快照记录字典并将时间字段转换为 datetime 对象"""
    data = dict(record)
    if "created_at" in data:
        parsed_created = _parse_optional_dt(data["created_at"])
        if parsed_created is None:
            # NOTE: 若历史快照中 created_at 为空，移除该键以回退到 ORM 默认时间戳
            data.pop("created_at")
        else:
            data["created_at"] = parsed_created
    if has_redeemed_at and "redeemed_at" in data:
        data["redeemed_at"] = _parse_optional_dt(data["redeemed_at"])
    return data


async def save_snapshot(db: AsyncSession, snapshot_dir: Path, reason: str) -> Path:
    """
    导出全量状态到带时间戳的本地 JSON 快照文件（采用临时文件原子替换落盘），
    提供现场意外断电双保险恢复能力
    """
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    sessions = (await db.execute(select(EventSession))).scalars().all()
    participants = (await db.execute(select(Participant))).scalars().all()
    prizes = (await db.execute(select(PrizeTier))).scalars().all()
    wins = (await db.execute(select(WinRecord))).scalars().all()
    rounds = (await db.execute(select(GameRound))).scalars().all()

    payload: Dict[str, Any] = {
        "reason": reason,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "sessions": [
            {
                "id": s.id,
                "title": s.title,
                "scene_preset": s.scene_preset,
                "join_mode": s.join_mode,
                "entry_pin": s.entry_pin,
                "expected_capacity": s.expected_capacity,
                "allow_join": s.allow_join,
                "preferred_ip": s.preferred_ip,
                "custom_config_json": s.custom_config_json,
                "created_at": _format_optional_dt(s.created_at),
            }
            for s in sessions
        ],
        "participants": [
            {
                "id": p.id,
                "session_id": p.session_id,
                "lucky_number": p.lucky_number,
                "display_name": p.display_name,
                "group_name": p.group_name,
                "identifier_code": p.identifier_code,
                "camp": p.camp,
                "source": p.source,
                "review_status": p.review_status,
                "session_token": p.session_token,
                "avatar_url": p.avatar_url,
                "weight_bonus": p.weight_bonus,
                "created_at": _format_optional_dt(p.created_at),
            }
            for p in participants
        ],
        "prizes": [
            {
                "id": t.id,
                "session_id": t.session_id,
                "name": t.name,
                "reward_desc": t.reward_desc,
                "total_quota": t.total_quota,
                "batch_size": t.batch_size,
                "allow_repeat_win": t.allow_repeat_win,
                "target_group": t.target_group,
                "visual_theme": t.visual_theme,
                "image_url": t.image_url,
                "sort_order": t.sort_order,
            }
            for t in prizes
        ],
        "wins": [
            {
                "id": w.id,
                "session_id": w.session_id,
                "prize_tier_id": w.prize_tier_id,
                "participant_id": w.participant_id,
                "status": w.status,
                "redemption_code": w.redemption_code,
                "created_at": _format_optional_dt(w.created_at),
                "redeemed_at": _format_optional_dt(w.redeemed_at),
            }
            for w in wins
        ],
        "rounds": [
            {
                "id": r.id,
                "session_id": r.session_id,
                "game_type": r.game_type,
                "status": r.status,
                "summary_json": r.summary_json,
                "created_at": _format_optional_dt(r.created_at),
            }
            for r in rounds
        ],
    }

    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
    safe_reason = "".join(ch if ch.isalnum() else "_" for ch in reason)[:24]
    file_path = snapshot_dir / f"snapshot_{ts}_{safe_reason}.json"
    tmp_path = file_path.with_suffix(".json.tmp")
    content = json.dumps(payload, ensure_ascii=False, indent=2)

    # NOTE: 先写入同目录 .tmp 文件再通过 os.replace 原子替换，防止写盘瞬间断电产生半截快照
    try:
        tmp_path.write_text(content, encoding="utf-8")
        os.replace(tmp_path, file_path)
    except OSError:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise

    return file_path


def list_snapshots(snapshot_dir: Path) -> List[str]:
    """列出本地可用快照文件名（按时间倒序）"""
    if not snapshot_dir.exists():
        return []
    return sorted([p.name for p in snapshot_dir.glob("snapshot_*.json")], reverse=True)


async def restore_from_snapshot(db: AsyncSession, snapshot_file: Path) -> None:
    """
    从指定快照文件原子恢复完整场次、名单池、奖项、中奖核销与游戏回合进度
    """
    if not snapshot_file.exists():
        raise FileNotFoundError(f"Snapshot not found: {snapshot_file.name}")

    # NOTE: 先完成 JSON 解析与顶层结构完整性校验，再执行任何写库操作，防止损坏文件清空现有数据
    payload = json.loads(snapshot_file.read_text(encoding="utf-8"))
    if not isinstance(payload, dict) or any(
        key not in payload or not isinstance(payload[key], list)
        for key in REQUIRED_SNAPSHOT_KEYS
    ):
        raise ValueError("Invalid snapshot structure")

    try:
        # NOTE: 严格按外键子表到父表的顺序清空旧记录
        await db.execute(delete(WinRecord))
        await db.execute(delete(GameRound))
        await db.execute(delete(PrizeTier))
        await db.execute(delete(Participant))
        await db.execute(delete(EventSession))

        # NOTE: 按外键父表到子表的顺序分层插入并 flush，确保启用 PRAGMA foreign_keys=ON 时约束始终满足
        for session_data in payload["sessions"]:
            parsed_session = _with_parsed_timestamps(session_data)
            parsed_session.setdefault("custom_config_json", "{}")
            db.add(EventSession(**parsed_session))
        await db.flush()

        for participant_data in payload["participants"]:
            parsed_participant = _with_parsed_timestamps(participant_data)
            parsed_participant.setdefault("avatar_url", None)
            db.add(Participant(**parsed_participant))
        for prize_data in payload["prizes"]:
            parsed_prize = dict(prize_data)
            parsed_prize.setdefault("image_url", None)
            db.add(PrizeTier(**parsed_prize))
        await db.flush()

        for win_data in payload["wins"]:
            db.add(WinRecord(**_with_parsed_timestamps(win_data, has_redeemed_at=True)))
        for round_data in payload["rounds"]:
            db.add(GameRound(**_with_parsed_timestamps(round_data)))
        await db.flush()

        await db.commit()
    except Exception:
        await db.rollback()
        raise
