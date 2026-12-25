from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.model.entities import EventSession, Participant
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.game_schema import StageGameStateView
from app.schema.participant_schema import ParticipantMeResponse, ParticipantSelfTicket
from app.schema.session_schema import SessionResponse, SessionUpdateRequest
from app.service import auth_service, network_service, raffle_service, roster_service
from app.service.game_engine_service import InMemoryGameEngine


def to_session_response(session_obj: EventSession) -> SessionResponse:
    """将活动场次 ORM 实体转换为响应视图"""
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
) -> Dict[str, Any]:
    """获取导播控制台全景聚合看板数据（强制本机鉴权）"""
    auth_service.verify_host_admin(client_host, admin_token, settings)

    session_obj = await session_repo.get_or_create_active_session(db)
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
        "online_count": len(online_ids),
        "snapshots": snapshot_repo.list_snapshots(settings.snapshot_dir),
    }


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
    return await get_approved_participants(db)


async def get_stage_init_data(
    db: AsyncSession,
    settings: AppSettings,
    online_ids: Set[int],
    game_engine: InMemoryGameEngine,
) -> Dict[str, Any]:
    """构建大屏投影端只读初始化数据（全部标识均已脱敏且不含核销码）"""
    session_obj = await session_repo.get_or_create_active_session(db)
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
        "participants": [roster_service.to_public_view(p, online_ids) for p in approved],
        "prizes": prizes,
        "recent_winners": [
            raffle_service.to_winner_public_view(raffle_service.to_winner_admin_view(w, t, p))
            for w, t, p in win_rows[:20]
        ],
        "game": game_engine.build_stage_state(),
    }


async def get_participant_self_state(
    db: AsyncSession,
    cookie_token: Optional[str],
    online_ids: Set[int],
) -> ParticipantMeResponse:
    """根据手机端 HttpOnly Cookie 恢复持久化入池资格与个人中奖核销券"""
    session_obj = await session_repo.get_or_create_active_session(db)
    person = await auth_service.resolve_participant_by_cookie(db, cookie_token)
    if person is None or person.session_id != session_obj.id:
        return ParticipantMeResponse(
            joined=False,
            session_title=session_obj.title,
            allow_join=session_obj.allow_join,
            require_pin=bool(session_obj.entry_pin),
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
    )
