from typing import List, Literal, Optional
from pydantic import BaseModel, Field

from app.schema.session_schema import CustomBrandingConfig

CampType = Literal["red", "blue"]
ReviewStatusType = Literal["pre_imported", "pending", "approved", "rejected"]


class ParticipantApplyRequest(BaseModel):
    """手机端主动扫码申请入池请求"""

    display_name: str = Field(min_length=1, max_length=32)
    group_name: str = Field(default="默认分组", max_length=32)
    identifier_code: str = Field(default="", max_length=32)
    entry_pin: Optional[str] = Field(default=None, max_length=8)
    avatar_url: Optional[str] = Field(default=None, max_length=255)


class ParticipantSelfUpdateRequest(BaseModel):
    """手机端已入池观众自助修改姓名、分组与头像请求"""

    display_name: Optional[str] = Field(default=None, min_length=1, max_length=32)
    group_name: Optional[str] = Field(default=None, max_length=32)
    avatar_url: Optional[str] = Field(default=None, max_length=255)


class RosterReviewRequest(BaseModel):
    """控制台批量审核入池申请请求"""

    participant_ids: List[int] = Field(min_length=1)
    approve: bool


class ParticipantManualAddRequest(BaseModel):
    """控制台手动新增现场嘉宾请求"""

    display_name: str = Field(min_length=1, max_length=32)
    identifier: str = Field(default="", max_length=64)
    group_name: str = Field(default="现场嘉宾", min_length=1, max_length=32)
    camp: Optional[CampType] = None
    weight_bonus: float = Field(default=1.0, ge=0.1, le=20.0)


class ParticipantAdminUpdateRequest(BaseModel):
    """控制台编辑嘉宾信息请求"""

    display_name: Optional[str] = Field(default=None, min_length=1, max_length=32)
    group_name: Optional[str] = Field(default=None, min_length=1, max_length=32)
    camp: Optional[CampType] = None
    weight_bonus: Optional[float] = Field(default=None, ge=0.1, le=20.0)


class ParticipantPublicView(BaseModel):
    """大屏与公开广播脱敏后的参与者视图"""

    id: int
    lucky_number: str
    display_name: str
    group_name: str
    masked_identifier: str
    camp: CampType
    review_status: ReviewStatusType
    avatar_url: Optional[str] = None
    weight_bonus: float
    is_online: bool = False


class ParticipantAdminView(ParticipantPublicView):
    """控制台完整参与者管理视图"""

    raw_identifier: str
    source: str


class ParticipantSelfTicket(BaseModel):
    """参与者手机端看到的个人中奖凭证（含 6 位动态核销码）"""

    win_record_id: int
    prize_name: str
    reward_desc: str
    status: str
    redemption_code: str


class ParticipantMeResponse(BaseModel):
    """手机端静默恢复会话响应"""

    joined: bool
    participant: Optional[ParticipantPublicView] = None
    tickets: List[ParticipantSelfTicket] = []
    session_title: str
    allow_join: bool
    require_pin: bool
    custom_config: CustomBrandingConfig = Field(default_factory=CustomBrandingConfig)
