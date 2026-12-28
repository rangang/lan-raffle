from typing import List, Literal, Optional

from pydantic import BaseModel, Field, field_validator

ScenePresetType = Literal["annual_party", "campus_event", "store_promo"]
JoinModeType = Literal["open", "whitelist_or_apply", "manual_review"]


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
        default="GALA LAN INTERACTIVE RAFFLE SYSTEM · STAGE LED",
        max_length=120,
    )
    logo_url: Optional[str] = Field(default=None, max_length=255)
    stage_bg_url: Optional[str] = Field(default=None, max_length=255)
    stage_bg_opacity: float = Field(default=0.45, ge=0.0, le=0.95)
    custom_primary_color: Optional[str] = Field(default=None, pattern=r"^#[0-9a-fA-F]{6}$")
    mobile_welcome_text: str = Field(
        default="免安装直连局域网 · 入池后锁屏熄屏资格永久保留",
        max_length=120,
    )
    qr_guide_text: str = Field(
        default="连入无外网 Wi-Fi 提示无法上网时，请选择【保持连接】",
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
