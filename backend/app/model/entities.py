from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.model.base import Base


def _utc_now() -> datetime:
    """获取带 UTC 时区的当前时间"""
    return datetime.now(timezone.utc)


class EventSession(Base):
    """活动场次配置表"""

    __tablename__ = "event_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(80), default="2026 盛典互动抽奖现场")
    scene_preset: Mapped[str] = mapped_column(String(32), default="annual_party")
    join_mode: Mapped[str] = mapped_column(String(32), default="open")
    entry_pin: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    expected_capacity: Mapped[int] = mapped_column(Integer, default=200)
    allow_join: Mapped[bool] = mapped_column(Boolean, default=True)
    preferred_ip: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    custom_config_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class Participant(Base):
    """持久化参与者名单池（严格解耦抽奖资格与实时 WebSocket 在线态）"""

    __tablename__ = "participants"
    __table_args__ = (
        UniqueConstraint("session_id", "lucky_number", name="uq_participant_session_lucky_number"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    lucky_number: Mapped[str] = mapped_column(String(24), index=True)
    display_name: Mapped[str] = mapped_column(String(64))
    group_name: Mapped[str] = mapped_column(String(64), default="默认分组")
    identifier_code: Mapped[str] = mapped_column(String(64), default="")
    camp: Mapped[str] = mapped_column(String(16), default="red")
    source: Mapped[str] = mapped_column(String(24), default="applied")
    review_status: Mapped[str] = mapped_column(String(24), default="approved", index=True)
    session_token: Mapped[Optional[str]] = mapped_column(String(96), unique=True, nullable=True, index=True)
    avatar_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    weight_bonus: Mapped[float] = mapped_column(Float, default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class PrizeTier(Base):
    """奖项阶梯配置表"""

    __tablename__ = "prize_tiers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    name: Mapped[str] = mapped_column(String(64))
    reward_desc: Mapped[str] = mapped_column(String(120), default="")
    total_quota: Mapped[int] = mapped_column(Integer, default=1)
    batch_size: Mapped[int] = mapped_column(Integer, default=1)
    allow_repeat_win: Mapped[bool] = mapped_column(Boolean, default=False)
    target_group: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    visual_theme: Mapped[str] = mapped_column(String(32), default="sphere_3d")
    image_url: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    sort_order: Mapped[int] = mapped_column(Integer, default=1)


class WinRecord(Base):
    """中奖与门店核销记录表"""

    __tablename__ = "win_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    prize_tier_id: Mapped[int] = mapped_column(ForeignKey("prize_tiers.id"), index=True)
    participant_id: Mapped[int] = mapped_column(ForeignKey("participants.id"), index=True)
    status: Mapped[str] = mapped_column(String(24), default="valid", index=True)
    redemption_code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
    redeemed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class GameRound(Base):
    """互动游戏回合归档表（游戏进行期纯内存累加，结束瞬间单次写入）"""

    __tablename__ = "game_rounds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    game_type: Mapped[str] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(24), default="finished")
    summary_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
