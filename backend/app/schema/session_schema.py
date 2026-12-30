import time
from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

ScenePresetType = Literal["annual_party", "campus_event", "store_promo"]
JoinModeType = Literal["open", "whitelist_or_apply", "manual_review"]
StageVisualModeType = Literal[
    "auto",
    "sphere_3d",
    "helix_3d",
    "grid_3d",
    "slot_machine",
    "marquee_grid",
    "lucky_wheel",
    "countdown",
]
CountdownModeType = Literal["target_time", "duration"]
CountdownStatusType = Literal["idle", "running", "paused", "celebrating"]
CountdownActionType = Literal["start", "pause", "resume", "reset", "celebrate"]


def _now_ms() -> int:
    """返回当前服务端 UTC 毫秒时间戳"""
    return int(time.time() * 1000)


class CountdownState(BaseModel):
    """大屏独立倒计时演出状态"""

    mode: CountdownModeType = "duration"
    status: CountdownStatusType = "idle"
    title: str = Field(default="重要时刻倒计时", max_length=40)
    subtitle: str = Field(default="全场聚焦 · 共同倒数", max_length=80)
    celebration_title: str = Field(default="新年快乐！", max_length=40)
    celebration_subtitle: str = Field(default="万事胜意 · 璀璨启程", max_length=80)
    duration_sec: int = Field(default=60, ge=5, le=86400)
    remaining_ms: int = Field(default=60000, ge=0)
    target_timestamp_ms: Optional[int] = None
    end_at_ms: Optional[int] = None
    server_now_ms: int = Field(default_factory=_now_ms)


class CountdownUpdatePayload(BaseModel):
    """导播控制台更新倒计时参数的局部载荷"""

    mode: Optional[CountdownModeType] = None
    title: Optional[str] = Field(default=None, max_length=40)
    subtitle: Optional[str] = Field(default=None, max_length=80)
    celebration_title: Optional[str] = Field(default=None, max_length=40)
    celebration_subtitle: Optional[str] = Field(default=None, max_length=80)
    duration_sec: Optional[int] = Field(default=None, ge=5, le=86400)
    target_timestamp_ms: Optional[int] = None


class StageControlState(BaseModel):
    """主控台统一管理的大屏显示与音频遥控状态"""

    visual_mode: StageVisualModeType = "auto"
    show_qr: bool = True
    show_prize_badge: bool = True
    show_participant_count: bool = True
    show_draw_button: bool = True
    bgm_playing: bool = False
    master_muted: bool = True
    bgm_volume: float = Field(default=0.35, ge=0.0, le=1.0)
    fanfare_volume: float = Field(default=0.85, ge=0.0, le=1.0)
    sfx_volume: float = Field(default=0.75, ge=0.0, le=1.0)
    countdown: CountdownState = Field(default_factory=CountdownState)


class StageControlUpdateRequest(BaseModel):
    """主控台更新大屏显示或触发一次性遥控动作的局部更新请求"""

    visual_mode: Optional[StageVisualModeType] = None
    show_qr: Optional[bool] = None
    show_prize_badge: Optional[bool] = None
    show_participant_count: Optional[bool] = None
    show_draw_button: Optional[bool] = None
    bgm_playing: Optional[bool] = None
    master_muted: Optional[bool] = None
    bgm_volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    fanfare_volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    sfx_volume: Optional[float] = Field(default=None, ge=0.0, le=1.0)
    dismiss_spotlight: bool = False
    countdown: Optional[CountdownUpdatePayload] = None
    countdown_action: Optional[CountdownActionType] = None


class NetworkInterfaceInfo(BaseModel):
    """本机局域网网卡信息"""

    name: str
    ip: str
    netmask: str
    cidr_prefix: int
    usable_hosts: int
    is_wireless: bool


class NetworkHealthReport(BaseModel):
    """千人级会场局域网组网体检报告"""

    interfaces: List[NetworkInterfaceInfo]
    selected_ip: str
    join_url: str
    warnings: List[str]


class SessionUpdateRequest(BaseModel):
    """导播控制台更新活动场次配置请求"""

    title: str = Field(min_length=1, max_length=60)
    scene_preset: ScenePresetType = "annual_party"
    join_mode: JoinModeType = "open"
    entry_pin: Optional[str] = Field(default=None, pattern=r"^\d{4}$")
    expected_capacity: int = Field(default=200, ge=10, le=5000)
    allow_join: bool = True
    preferred_ip: Optional[str] = None


class CustomBrandingConfig(BaseModel):
    """全维度品牌视觉、自定义音频与动态敏感词配置"""

    subtitle: str = Field(
        default="",
        max_length=120,
    )
    logo_url: Optional[str] = Field(default=None, max_length=255)
    stage_bg_url: Optional[str] = Field(default=None, max_length=255)
    stage_bg_opacity: float = Field(default=0.45, ge=0.0, le=0.95)
    custom_primary_color: Optional[str] = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    mobile_welcome_text: str = Field(
        default="欢迎参与现场互动",
        max_length=120,
    )
    qr_guide_text: str = Field(
        default="扫码加入现场奖池",
        max_length=120,
    )
    bgm_audio_url: Optional[str] = Field(default=None, max_length=255)
    fanfare_audio_url: Optional[str] = Field(default=None, max_length=255)
    sfx_audio_url: Optional[str] = Field(default=None, max_length=255)
    custom_blocked_words: List[str] = Field(default_factory=list)

    @field_validator(
        "logo_url",
        "stage_bg_url",
        "bgm_audio_url",
        "fanfare_audio_url",
        "sfx_audio_url",
    )
    @classmethod
    def validate_local_media_url(cls, value: Optional[str]) -> Optional[str]:
        """校验自定义媒体路径非空时必须指向本地 /media/ 目录且禁止路径穿越"""
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            return None
        if not cleaned.startswith("/media/") or ".." in cleaned or "\\" in cleaned:
            raise ValueError("自定义媒体 URL 必须以 /media/ 开头且不得包含路径穿越字符")
        return cleaned


class SessionResponse(BaseModel):
    """活动场次配置响应"""

    id: int
    title: str
    scene_preset: ScenePresetType
    join_mode: JoinModeType
    has_entry_pin: bool
    entry_pin_preview: Optional[str] = None
    expected_capacity: int
    allow_join: bool
    preferred_ip: Optional[str] = None
    custom_config: CustomBrandingConfig = Field(default_factory=CustomBrandingConfig)


class SnapshotRestoreRequest(BaseModel):
    """快照恢复请求"""

    snapshot_name: str


class BenchmarkRequest(BaseModel):
    """内置虚拟观众并发协程压测请求"""

    virtual_users: int = Field(default=1000, ge=50, le=2000)
    rounds_per_user: int = Field(default=3, ge=1, le=10)


class BenchmarkReport(BaseModel):
    """千人级虚拟观众压测自检报告"""

    virtual_users: int
    total_messages: int
    duration_ms: float
    throughput_msg_per_sec: float
    p95_latency_ms: float
    rss_memory_mb: float
    fd_soft_limit: int
    passed: bool
    notes: List[str]
