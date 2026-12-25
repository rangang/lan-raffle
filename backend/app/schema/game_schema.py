from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

GameType = Literal["idle", "survivor_quiz", "tug_of_war", "barrage_lucky_bag"]


class QuizQuestionPayload(BaseModel):
    """一站到底题目配置"""

    prompt: str = Field(min_length=1, max_length=120)
    options: List[str] = Field(min_length=2, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    time_limit_sec: int = Field(default=8, ge=3, le=30)


class GameDirectorCommand(BaseModel):
    """导播控制台切换或操控互动游戏指令"""

    action: Literal[
        "switch_game",
        "quiz_push_question",
        "quiz_reveal_answer",
        "tug_start",
        "tug_finish",
        "lucky_bag_start",
        "freeze_barrage_draw",
        "reset_to_idle",
    ]
    game_type: Optional[GameType] = None
    question: Optional[QuizQuestionPayload] = None
    duration_sec: int = Field(default=30, ge=5, le=180)
    bag_reward_quota: int = Field(default=20, ge=1, le=500)
    double_winner_camp_weight: bool = True


class LeaderboardEntry(BaseModel):
    """排行榜单项"""

    participant_id: int
    display_name: str
    group_name: str
    score: int


class BarrageItemView(BaseModel):
    """星光弹幕单项"""

    barrage_id: int
    participant_id: int
    display_name: str
    content: str


class StageGameStateView(BaseModel):
    """推送给大屏 15Hz 渲染的游戏完整状态快照"""

    active_game: GameType
    phase: str
    survivor_count: int = 0
    question_prompt: str = ""
    question_options: List[str] = []
    revealed_answer_index: Optional[int] = None
    survivor_ids: List[int] = []
    red_score: int = 0
    blue_score: int = 0
    red_top5: List[LeaderboardEntry] = []
    blue_top5: List[LeaderboardEntry] = []
    recent_barrages: List[BarrageItemView] = []
    frozen_winner: Optional[BarrageItemView] = None
    remaining_lucky_bags: int = 0
    option_counts: Dict[int, int] = {}
