import json
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import sensitive_filter
from app.core.config import AppSettings
from app.core.logger import get_logger
from app.model.entities import EventSession, Participant
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.game_schema import StageGameStateView
from app.schema.participant_schema import ParticipantMeResponse, ParticipantSelfTicket
from app.schema.session_schema import (
    CountdownActionType,
    CountdownState,
    CountdownUpdatePayload,
    CustomBrandingConfig,
    SessionResponse,
    SessionUpdateRequest,
    StageControlState,
    StageControlUpdateRequest,
)
from app.service import auth_service, network_service, raffle_service, roster_service
from app.service.game_engine_service import InMemoryGameEngine

logger = get_logger(__name__)


def parse_custom_config(raw_json: Optional[str]) -> CustomBrandingConfig:
    """安全反序列化场次自定义品牌与音轨配置，损坏时回退至默认配置"""
    if not raw_json:
        return CustomBrandingConfig()
    try:
        parsed = json.loads(raw_json)
        if not isinstance(parsed, dict):
            return CustomBrandingConfig()
        return CustomBrandingConfig.model_validate(parsed)
    except (json.JSONDecodeError, ValidationError):
        logger.warning("Failed to parse custom_config_json; falling back to default config")
        return CustomBrandingConfig()


def _sanitize_optional_url(raw_url: Optional[str]) -> Optional[str]:
    """清理可选媒体路径并移除空白"""
    if raw_url is None:
        return None
    cleaned = sensitive_filter.sanitize_plain_text(raw_url)
    return cleaned or None


def to_session_response(session_obj: EventSession) -> SessionResponse:
    """将活动场次 ORM 实体转换为响应视图"""
    custom_config = parse_custom_config(session_obj.custom_config_json)
    return SessionResponse(
        id=session_obj.id,
        title=session_obj.title,
        scene_preset=session_obj.scene_preset,  # type: ignore[arg-type]
        join_mode=session_obj.join_mode,  # type: ignore[arg-type]
        has_entry_pin=bool(session_obj.entry_pin),
        entry_pin_preview=session_obj.entry_pin,
        expected_capacity=session_obj.expected_capacity,
        allow_join=session_obj.allow_join,
        preferred_ip=session_obj.preferred_ip,
        custom_config=custom_config,
    )


async def get_active_session_response(db: AsyncSession) -> SessionResponse:
    """获取当前活跃场次的配置视图"""
    session_obj = await session_repo.get_or_create_active_session(db)
    return to_session_response(session_obj)


async def get_approved_participants(db: AsyncSession) -> List[Participant]:
    """获取当前活跃场次中全部已通过审核的参与者列表，供内存游戏引擎同步缓存"""
    session_obj = await session_repo.get_or_create_active_session(db)
    return await participant_repo.list_participants(db, session_obj.id, "approved")


async def get_admin_dashboard_data(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    online_ids: Set[int],
    game_state: StageGameStateView,
    stage_control: Optional[StageControlState] = None,
) -> Dict[str, Any]:
    """获取导播控制台全景聚合看板数据（强制本机鉴权）"""
    auth_service.verify_host_admin(client_host, admin_token, settings)

    session_obj = await session_repo.get_or_create_active_session(db)
    custom_config = parse_custom_config(session_obj.custom_config_json)
    sensitive_filter.set_custom_blocked_words(custom_config.custom_blocked_words)
    participants = await participant_repo.list_participants(db, session_obj.id)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    return {
        "session": to_session_response(session_obj),
        "network": net_report,
        "roster": [roster_service.to_admin_view(p, online_ids) for p in participants],
        "prizes": prizes,
        "winners": [raffle_service.to_winner_admin_view(w, t, p) for w, t, p in win_rows],
        "game": game_state,
        "stage_control": with_fresh_stage_control_clock(stage_control),
        "online_count": len(online_ids),
        "snapshots": snapshot_repo.list_snapshots(settings.snapshot_dir),
    }


def with_fresh_stage_control_clock(
    stage_control: Optional[StageControlState],
) -> StageControlState:
    """仅在倒计时模式或倒计时运行中刷新服务端基准时钟，兼顾大屏重连校时与非倒计时态结构稳定"""
    base = stage_control or StageControlState()
    cd = base.countdown
    if base.visual_mode != "countdown" and cd.status != "running":
        return base
    now_ms = int(time.time() * 1000)
    cd_updates: Dict[str, Any] = {"server_now_ms": now_ms}
    if cd.status == "running" and cd.end_at_ms is not None:
        cd_updates["remaining_ms"] = max(0, cd.end_at_ms - now_ms)
    return base.model_copy(update={"countdown": cd.model_copy(update=cd_updates)})


def _apply_countdown_update(
    current: CountdownState,
    patch: Optional[CountdownUpdatePayload],
    action: Optional[CountdownActionType],
) -> CountdownState:
    """合并倒计时参数并执行服务端状态流转，保证运行中改文案不重置计时且目标时刻不可暂停"""
    now_ms = int(time.time() * 1000)
    next_cd = current.model_copy(update={"server_now_ms": now_ms})

    if patch is not None:
        raw_updates = patch.model_dump(exclude_none=True)
        for text_field in ("title", "subtitle", "celebration_title", "celebration_subtitle"):
            if text_field in raw_updates:
                cleaned = sensitive_filter.sanitize_plain_text(str(raw_updates[text_field]))
                raw_updates[text_field] = cleaned

        # NOTE: 切换计时模式时，若未紧跟 start 动作，将状态重置回待机以防两种计时基准混淆
        if "mode" in raw_updates and raw_updates["mode"] != next_cd.mode:
            raw_updates["status"] = "idle"
            raw_updates["end_at_ms"] = None
            target_duration = int(raw_updates.get("duration_sec", next_cd.duration_sec))
            raw_updates["remaining_ms"] = target_duration * 1000
        elif "duration_sec" in raw_updates and next_cd.status == "idle":
            raw_updates["remaining_ms"] = int(raw_updates["duration_sec"]) * 1000

        next_cd = next_cd.model_copy(update=raw_updates)

    if action == "start":
        if next_cd.mode == "target_time":
            if next_cd.target_timestamp_ms is None:
                raise ValueError("目标时刻模式下请先选择有效的目标时间")
            if next_cd.target_timestamp_ms <= now_ms:
                next_cd = next_cd.model_copy(
                    update={
                        "status": "celebrating",
                        "remaining_ms": 0,
                        "end_at_ms": None,
                        "server_now_ms": now_ms,
                    }
                )
            else:
                next_cd = next_cd.model_copy(
                    update={
                        "status": "running",
                        "end_at_ms": next_cd.target_timestamp_ms,
                        "remaining_ms": next_cd.target_timestamp_ms - now_ms,
                        "server_now_ms": now_ms,
                    }
                )
        else:
            start_ms = (
                next_cd.remaining_ms
                if next_cd.status == "paused" and next_cd.remaining_ms > 0
                else next_cd.duration_sec * 1000
            )
            next_cd = next_cd.model_copy(
                update={
                    "status": "running",
                    "remaining_ms": start_ms,
                    "end_at_ms": now_ms + start_ms,
                    "server_now_ms": now_ms,
                }
            )
    elif action == "pause":
        if next_cd.mode != "duration":
            raise ValueError("目标时刻倒计时不支持暂停")
        if next_cd.status == "running" and next_cd.end_at_ms is not None:
            rem = max(0, next_cd.end_at_ms - now_ms)
            next_cd = next_cd.model_copy(
                update={
                    "status": "paused",
                    "remaining_ms": rem,
                    "end_at_ms": None,
                    "server_now_ms": now_ms,
                }
            )
    elif action == "resume":
        if next_cd.mode != "duration":
            raise ValueError("目标时刻倒计时不支持继续操作")
        if next_cd.status == "paused":
            if next_cd.remaining_ms <= 0:
                next_cd = next_cd.model_copy(
                    update={
                        "status": "celebrating",
                        "remaining_ms": 0,
                        "end_at_ms": None,
                        "server_now_ms": now_ms,
                    }
                )
            else:
                next_cd = next_cd.model_copy(
                    update={
                        "status": "running",
                        "end_at_ms": now_ms + next_cd.remaining_ms,
                        "server_now_ms": now_ms,
                    }
                )
    elif action == "reset":
        next_cd = next_cd.model_copy(
            update={
                "status": "idle",
                "end_at_ms": None,
                "remaining_ms": next_cd.duration_sec * 1000,
                "server_now_ms": now_ms,
            }
        )
    elif action == "celebrate":
        next_cd = next_cd.model_copy(
            update={
                "status": "celebrating",
                "remaining_ms": 0,
                "end_at_ms": None,
                "server_now_ms": now_ms,
            }
        )

    return next_cd


def update_stage_control(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    current: StageControlState,
    payload: StageControlUpdateRequest,
) -> StageControlState:
    """校验本机导播权限并合并更新大屏展示、音频遥控与倒计时状态"""
    auth_service.verify_host_admin(client_host, admin_token, settings)

    updates = payload.model_dump(
        exclude_none=True,
        exclude={"dismiss_spotlight", "countdown", "countdown_action"},
    )
    # NOTE: 主控台主动开启背景音乐且未显式静音时，同步解除大屏静音，避免首开无声
    if updates.get("bgm_playing") is True and "master_muted" not in updates and current.master_muted:
        updates["master_muted"] = False

    updates["countdown"] = _apply_countdown_update(
        current=current.countdown,
        patch=payload.countdown,
        action=payload.countdown_action,
    )
    return current.model_copy(update=updates)


async def update_session_settings(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: SessionUpdateRequest,
) -> Tuple[SessionResponse, str]:
    """更新场次配置并返回更新后的场次视图与最新扫码入池地址"""
    auth_service.verify_host_admin(client_host, admin_token, settings)

    session_obj = await session_repo.get_or_create_active_session(db)
    updated = await session_repo.update_active_session(db, session_obj, payload)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=updated.expected_capacity,
        preferred_ip=updated.preferred_ip,
    )
    return to_session_response(updated), net_report.join_url


async def update_custom_branding_config(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: CustomBrandingConfig,
) -> SessionResponse:
    """更新活动自定义视觉、音轨与动态敏感词配置，同步内存词表并自动落盘容灾快照"""
    auth_service.verify_host_admin(client_host, admin_token, settings)

    sanitized_words = [
        cleaned
        for raw_word in payload.custom_blocked_words
        if (cleaned := sensitive_filter.sanitize_plain_text(raw_word))
    ]
    sanitized_config = CustomBrandingConfig(
        subtitle=sensitive_filter.sanitize_plain_text(payload.subtitle),
        logo_url=_sanitize_optional_url(payload.logo_url),
        stage_bg_url=_sanitize_optional_url(payload.stage_bg_url),
        stage_bg_opacity=payload.stage_bg_opacity,
        custom_primary_color=payload.custom_primary_color,
        mobile_welcome_text=sensitive_filter.sanitize_plain_text(payload.mobile_welcome_text),
        qr_guide_text=sensitive_filter.sanitize_plain_text(payload.qr_guide_text),
        bgm_audio_url=_sanitize_optional_url(payload.bgm_audio_url),
        fanfare_audio_url=_sanitize_optional_url(payload.fanfare_audio_url),
        sfx_audio_url=_sanitize_optional_url(payload.sfx_audio_url),
        custom_blocked_words=sanitized_words,
    )

    session_obj = await session_repo.get_or_create_active_session(db)
    config_json = json.dumps(sanitized_config.model_dump(), ensure_ascii=False)
    updated = await session_repo.update_custom_config_json(db, session_obj, config_json)
    sensitive_filter.set_custom_blocked_words(sanitized_config.custom_blocked_words)
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="update_custom_config")
    return to_session_response(updated)


async def restore_snapshot_by_name(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    snapshot_name: str,
) -> List[Participant]:
    """
    校验本机管理权限与快照文件名安全性，执行快照原子恢复，
    并返回恢复后的已审核参与者列表供调用方刷新内存游戏缓存
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    # NOTE: 严格校验文件名格式与解析后的父目录，杜绝任何形式的路径穿越读取
    safe_name = Path(snapshot_name).name
    if (
        snapshot_name != safe_name
        or not safe_name.startswith("snapshot_")
        or not safe_name.endswith(".json")
    ):
        raise ValueError("非法快照文件名")

    snapshot_root = settings.snapshot_dir.resolve()
    target_path = (snapshot_root / safe_name).resolve()
    if target_path.parent != snapshot_root:
        raise ValueError("非法快照路径")

    await snapshot_repo.restore_from_snapshot(db, target_path)
    restored_session = await session_repo.get_or_create_active_session(db)
    restored_cfg = parse_custom_config(restored_session.custom_config_json)
    sensitive_filter.set_custom_blocked_words(restored_cfg.custom_blocked_words)
    return await get_approved_participants(db)


async def get_stage_init_data(
    db: AsyncSession,
    settings: AppSettings,
    online_ids: Set[int],
    game_engine: InMemoryGameEngine,
    stage_control: Optional[StageControlState] = None,
) -> Dict[str, Any]:
    """构建大屏投影端只读初始化数据（全部标识均已脱敏且不含核销码）"""
    session_obj = await session_repo.get_or_create_active_session(db)
    custom_config = parse_custom_config(session_obj.custom_config_json)
    sensitive_filter.set_custom_blocked_words(custom_config.custom_blocked_words)
    approved = await participant_repo.list_participants(db, session_obj.id, "approved")
    game_engine.sync_roster_cache(approved)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    return {
        "title": session_obj.title,
        "scene_preset": session_obj.scene_preset,
        "allow_join": session_obj.allow_join,
        "join_url": net_report.join_url,
        "custom_config": custom_config,
        "participants": [roster_service.to_public_view(p, online_ids) for p in approved],
        "prizes": prizes,
        "recent_winners": [
            raffle_service.to_winner_public_view(raffle_service.to_winner_admin_view(w, t, p))
            for w, t, p in win_rows[:20]
        ],
        "game": game_engine.build_stage_state(),
        "stage_control": with_fresh_stage_control_clock(stage_control),
    }


async def get_participant_self_state(
    db: AsyncSession,
    cookie_token: Optional[str],
    online_ids: Set[int],
) -> ParticipantMeResponse:
    """根据手机端 HttpOnly Cookie 恢复持久化入池资格与个人中奖核销券"""
    session_obj = await session_repo.get_or_create_active_session(db)
    custom_config = parse_custom_config(session_obj.custom_config_json)
    sensitive_filter.set_custom_blocked_words(custom_config.custom_blocked_words)
    person = await auth_service.resolve_participant_by_cookie(db, cookie_token)
    if person is None or person.session_id != session_obj.id:
        return ParticipantMeResponse(
            joined=False,
            session_title=session_obj.title,
            allow_join=session_obj.allow_join,
            require_pin=bool(session_obj.entry_pin),
            custom_config=custom_config,
        )

    win_rows = await raffle_repo.list_win_details(db, session_obj.id, person.id)
    tickets = [
        ParticipantSelfTicket(
            win_record_id=rec.id,
            prize_name=prize.name,
            reward_desc=prize.reward_desc,
            status=rec.status,
            redemption_code=rec.redemption_code,
        )
        for rec, prize, _ in win_rows
    ]
    return ParticipantMeResponse(
        joined=True,
        participant=roster_service.to_public_view(person, online_ids),
        tickets=tickets,
        session_title=session_obj.title,
        allow_join=session_obj.allow_join,
        require_pin=bool(session_obj.entry_pin),
        custom_config=custom_config,
    )
