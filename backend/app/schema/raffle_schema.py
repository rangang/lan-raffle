from typing import List, Literal, Optional
from pydantic import BaseModel, Field

VisualThemeType = Literal[
    "sphere_3d",
    "helix_3d",
    "grid_3d",
    "slot_machine",
    "marquee_grid",
    "lucky_wheel",
]


class PrizeTierCreateRequest(BaseModel):
    """创建奖项请求"""

    name: str = Field(min_length=1, max_length=40)
    reward_desc: str = Field(default="", max_length=100)
    total_quota: int = Field(ge=1, le=1000)
    batch_size: int = Field(default=1, ge=1, le=100)
    allow_repeat_win: bool = False
    target_group: Optional[str] = Field(default=None, max_length=32)
    visual_theme: VisualThemeType = "sphere_3d"
    image_url: Optional[str] = Field(default=None, max_length=255)
    sort_order: int = Field(default=1, ge=1, le=100)


class PrizeTierUpdateRequest(BaseModel):
    """更新奖项请求（所有字段均可选）"""

    name: Optional[str] = Field(default=None, min_length=1, max_length=40)
    reward_desc: Optional[str] = Field(default=None, max_length=100)
    total_quota: Optional[int] = Field(default=None, ge=1, le=1000)
    batch_size: Optional[int] = Field(default=None, ge=1, le=100)
    allow_repeat_win: Optional[bool] = None
    target_group: Optional[str] = Field(default=None, max_length=32)
    visual_theme: Optional[VisualThemeType] = None
    image_url: Optional[str] = Field(default=None, max_length=255)
    sort_order: Optional[int] = Field(default=None, ge=1, le=100)


class PrizeTierView(BaseModel):
    """奖项状态视图"""

    id: int
    name: str
    reward_desc: str
    total_quota: int
    drawn_count: int
    batch_size: int
    allow_repeat_win: bool
    target_group: Optional[str]
    visual_theme: VisualThemeType
    image_url: Optional[str] = None
    sort_order: int


class RaffleDrawRequest(BaseModel):
    """执行服务端真随机开奖请求"""

    prize_tier_id: int
    count: Optional[int] = Field(default=None, ge=1, le=100)
    require_currently_online: bool = False
    candidate_participant_ids: Optional[List[int]] = None


class ForfeitRedrawRequest(BaseModel):
    """缺席作废并补抽 1 人请求"""

    win_record_id: int
    require_currently_online: bool = False


class RedeemCodeRequest(BaseModel):
    """门店/领奖台核销 6 位中奖码请求"""

    redemption_code: str = Field(min_length=6, max_length=8)


class WinnerPublicView(BaseModel):
    """大屏脱敏中奖记录视图（不含防伪核销码，防台下观众偷拍代领）"""

    win_record_id: int
    prize_tier_id: int
    prize_name: str
    reward_desc: str
    prize_image_url: Optional[str] = None
    participant_id: int
    lucky_number: str
    display_name: str
    group_name: str
    masked_identifier: str
    avatar_url: Optional[str] = None
    status: str


class WinnerAdminView(WinnerPublicView):
    """控制台完整中奖记录视图（含核销码核对）"""

    redemption_code: str
