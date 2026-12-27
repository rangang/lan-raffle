from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

GameType = Literal[
    "idle",
    "survivor_quiz",
    "tug_of_war",
    "barrage_lucky_bag",
    "cash_rush",
    "majority_vote",
    "mosaic_reveal",
]


class QuizQuestionPayload(BaseModel):
    """一站到底题目配置"""

    prompt: str = Field(min_length=1, max_length=120)
    options: List[str] = Field(min_length=2, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    time_limit_sec: int = Field(default=8, ge=3, le=30)


class MajorityTopicPayload(BaseModel):
    """心有灵犀多数派题目配置"""

    prompt: str = Field(min_length=1, max_length=120)
    options: List[str] = Field(min_length=2, max_length=6)


class MosaicPuzzlePayload(BaseModel):
    """马赛克大揭秘拼图配置"""

    prompt: str = Field(default="猜猜大屏上是什么？", min_length=1, max_length=120)
    puzzle_key: str = Field(default="coffee", min_length=1, max_length=64)
    image_url: Optional[str] = Field(default=None, max_length=255)
    options: List[str] = Field(min_length=2, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    duration_sec: int = Field(default=15, ge=5, le=60)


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
        "cash_start",
        "cash_finish",
        "majority_push_topic",
        "majority_reveal",
        "mosaic_start",
        "mosaic_reveal_answer",
        "reset_to_idle",
    ]
    game_type: Optional[GameType] = None
    question: Optional[QuizQuestionPayload] = None
    duration_sec: int = Field(default=30, ge=5, le=180)
    bag_reward_quota: int = Field(default=20, ge=1, le=500)
    double_winner_camp_weight: bool = True
    qualify_top_n: int = Field(default=10, ge=1, le=500)
    cash_finals_only: bool = False
    majority_topic: Optional[MajorityTopicPayload] = None
    mosaic_puzzle: Optional[MosaicPuzzlePayload] = None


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

    # 疯狂数钞票状态
    cash_total: int = 0
    cash_is_finals: bool = False
    cash_top10: List[LeaderboardEntry] = Field(default_factory=list)
    cash_finalist_ids: List[int] = Field(default_factory=list)

    # 心有灵犀多数派状态
    majority_prompt: str = ""
    majority_options: List[str] = Field(default_factory=list)
    majority_counts: Dict[int, int] = Field(default_factory=dict)
    majority_winning_option: Optional[int] = None
    majority_outlier_name: Optional[str] = None
    majority_outlier_option: Optional[int] = None
    majority_top5: List[LeaderboardEntry] = Field(default_factory=list)

    # 马赛克大揭秘状态
    mosaic_prompt: str = ""
    mosaic_puzzle_key: str = "coffee"
    mosaic_image_url: Optional[str] = None
    mosaic_options: List[str] = Field(default_factory=list)
    mosaic_progress: float = 0.0
    mosaic_revealed_answer: Optional[int] = None
    mosaic_top5: List[LeaderboardEntry] = Field(default_factory=list)
