import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import EventSession, GameRound, Participant, PrizeTier, WinRecord


async def save_snapshot(db: AsyncSession, snapshot_dir: Path, reason: str) -> Path:
    """
    导出全量状态到带时间戳的本地 JSON 快照文件，提供现场意外断电双保险恢复能力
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
                "weight_bonus": p.weight_bonus,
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
            }
            for r in rounds
        ],
    }

    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
    safe_reason = "".join(ch if ch.isalnum() else "_" for ch in reason)[:24]
    file_path = snapshot_dir / f"snapshot_{ts}_{safe_reason}.json"
    file_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return file_path


def list_snapshots(snapshot_dir: Path) -> List[str]:
    """列出本地可用快照文件名（按时间倒序）"""
    if not snapshot_dir.exists():
        return []
    return sorted([p.name for p in snapshot_dir.glob("snapshot_*.json")], reverse=True)


async def restore_from_snapshot(db: AsyncSession, snapshot_file: Path) -> None:
    """
    从指定快照文件原子恢复完整场次、名单池、奖项与已开奖进度
    """
    if not snapshot_file.exists():
        raise FileNotFoundError(f"Snapshot not found: {snapshot_file.name}")

    # NOTE: 先完成 JSON 解析与结构校验，再执行任何写库操作，防止损坏文件清空现有数据
    payload = json.loads(snapshot_file.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Invalid snapshot format: root payload must be a JSON object")

    try:
        # NOTE: 严格按外键子表到父表的顺序清空旧记录
        await db.execute(delete(WinRecord))
        await db.execute(delete(GameRound))
        await db.execute(delete(PrizeTier))
        await db.execute(delete(Participant))
        await db.execute(delete(EventSession))

        # NOTE: 按外键父表到子表的顺序分层插入并 flush，确保启用 PRAGMA foreign_keys=ON 时约束始终满足
        for session_data in payload.get("sessions", []):
            db.add(EventSession(**session_data))
        await db.flush()

        for participant_data in payload.get("participants", []):
            db.add(Participant(**participant_data))
        for prize_data in payload.get("prizes", []):
            db.add(PrizeTier(**prize_data))
        await db.flush()

        for win_data in payload.get("wins", []):
            db.add(WinRecord(**win_data))
        for round_data in payload.get("rounds", []):
            db.add(GameRound(**round_data))
        await db.flush()

        await db.commit()
    except Exception:
        await db.rollback()
        raise
