from typing import List, Literal, Optional

from pydantic import BaseModel, Field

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
