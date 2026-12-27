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


class RosterReviewRequest(BaseModel):
    """控制台批量审核入池申请请求"""

    participant_ids: List[int] = Field(min_length=1)
    approve: bool


class ParticipantPublicView(BaseModel):
    """大屏与公开广播脱敏后的参与者视图"""

    id: int
    lucky_number: str
    display_name: str
    group_name: str
    masked_identifier: str
    camp: CampType
    review_status: ReviewStatusType
    weight_bonus: int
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
