from collections import deque
import secrets
import time
from typing import Any, Deque, Dict, List, Optional, Set, Tuple

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import contains_sensitive_word, sanitize_plain_text
from app.model.entities import Participant
from app.repository import game_repo, participant_repo, session_repo, snapshot_repo
from app.schema.game_schema import (
    BarrageItemView,
    GameDirectorCommand,
    GameType,
    LeaderboardEntry,
    StageGameStateView,
)
from app.service import auth_service

_RNG = secrets.SystemRandom()


class InMemoryGameEngine:
    """
    千人级内存高频游戏状态机：
    所有答题、200ms 拔河增量分、弹幕与福袋扣减均在单进程事件循环内无锁原子执行，
    彻底规避高频交互期的 SQLite 磁盘 I/O 争用
    """

    def __init__(self) -> None:
        self.active_game: GameType = "idle"
        self.phase: str = "idle"
        self._participant_meta: Dict[int, Tuple[str, str, str]] = {}

        # 一站到底状态
        self._survivor_ids: Set[int] = set()
        self._quiz_initialized: bool = False
        self._question_prompt: str = ""
        self._question_options: List[str] = []
        self._correct_index: int = 0
        self._revealed_answer: Optional[int] = None
        self._current_answers: Dict[int, int] = {}

        # 红蓝大拔河状态
        self._red_score: int = 0
        self._blue_score: int = 0
        self._individual_tug_scores: Dict[int, int] = {}

        # 星光弹幕墙与天降福袋雨状态
        self._barrage_seq: int = 0
        self._barrages: Deque[BarrageItemView] = deque(maxlen=40)
        self._frozen_winner: Optional[BarrageItemView] = None
        self._remaining_bags: int = 0
        self._bag_claimed_pids: Set[int] = set()

        # 疯狂数钞票状态
        self._cash_total: int = 0
        self._cash_is_finals: bool = False
        self._cash_scores: Dict[int, int] = {}
        self._cash_finalist_ids: List[int] = []
        self._cash_finalist_set: Set[int] = set()

        # 心有灵犀多数派状态
        self._majority_prompt: str = ""
        self._majority_options: List[str] = []
        self._majority_votes: Dict[int, int] = {}
        self._majority_winning_option: Optional[int] = None
        self._majority_outlier_name: Optional[str] = None
        self._majority_outlier_option: Optional[int] = None
        self._majority_scores: Dict[int, int] = {}

        # 马赛克大揭秘状态
        self._mosaic_prompt: str = ""
        self._mosaic_puzzle_key: str = "coffee"
        self._mosaic_image_url: Optional[str] = None
        self._mosaic_options: List[str] = []
        self._mosaic_correct_index: int = 0
        self._mosaic_started_at: float = 0.0
        self._mosaic_duration_sec: int = 15
        self._mosaic_answered_pids: Set[int] = set()
        self._mosaic_revealed_answer: Optional[int] = None
        self._mosaic_scores: Dict[int, int] = {}

    @property
    def remaining_lucky_bags(self) -> int:
        """当前剩余福袋配额（供 WebSocket 抢福袋 O(1) 读取）"""
        return self._remaining_bags

    def sync_roster_cache(self, participants: List[Participant]) -> None:
        """同步已通过审核的参与者元数据至内存字典，供 O(1) 计分使用"""
        self._participant_meta = {
            p.id: (p.display_name, p.group_name, p.camp)
            for p in participants
            if p.review_status == "approved"
        }

    def register_single_approved(self, person: Participant) -> None:
        """新审核通过或免审入池时增量同步"""
        if person.review_status == "approved":
            self._participant_meta[person.id] = (person.display_name, person.group_name, person.camp)

    async def execute_director_command(
        self,
        db: AsyncSession,
        settings: AppSettings,
        client_host: Optional[str],
        admin_token: Optional[str],
        cmd: GameDirectorCommand,
    ) -> StageGameStateView:
        """处理导播控制台游戏状态切换与回合结算指令"""
        auth_service.verify_host_admin(client_host, admin_token, settings)
        active_session = await session_repo.get_or_create_active_session(db)
        approved = await participant_repo.list_participants(db, active_session.id, "approved")
        self.sync_roster_cache(approved)

        if cmd.action == "reset_to_idle":
            self.active_game = "idle"
            self.phase = "idle"
            self._quiz_initialized = False

        elif cmd.action == "switch_game" and cmd.game_type:
            self.active_game = cmd.game_type
            self.phase = "ready"
            if cmd.game_type == "survivor_quiz":
                self._survivor_ids = set(self._participant_meta.keys())
                self._quiz_initialized = True
                self._revealed_answer = None

        elif cmd.action == "quiz_push_question" and cmd.question:
            self.active_game = "survivor_quiz"
            if not self._quiz_initialized or not self._survivor_ids:
                self._survivor_ids = set(self._participant_meta.keys())
                self._quiz_initialized = True
            self.phase = "answering"
            self._question_prompt = sanitize_plain_text(cmd.question.prompt)
            self._question_options = [sanitize_plain_text(opt) for opt in cmd.question.options]
            self._correct_index = cmd.question.correct_index
            self._revealed_answer = None
            self._current_answers.clear()

        elif cmd.action == "quiz_reveal_answer":
            if self.active_game == "survivor_quiz" and self.phase == "answering":
                self.phase = "revealed"
                self._revealed_answer = self._correct_index
                self._survivor_ids = {
                    pid
                    for pid in self._survivor_ids
                    if self._current_answers.get(pid) == self._correct_index
                }
                await game_repo.archive_game_round(
                    db,
                    session_id=active_session.id,
                    game_type="survivor_quiz",
                    summary={
                        "question": self._question_prompt,
                        "survivor_count": len(self._survivor_ids),
                        "survivor_ids": sorted(self._survivor_ids),
                    },
                )

        elif cmd.action == "tug_start":
            self.active_game = "tug_of_war"
            self.phase = "running"
            self._red_score = 0
            self._blue_score = 0
            self._individual_tug_scores.clear()

        elif cmd.action == "tug_finish":
            self.active_game = "tug_of_war"
            self.phase = "finished"
            winning_camp = "red" if self._red_score >= self._blue_score else "blue"
            if cmd.double_winner_camp_weight and (self._red_score > 0 or self._blue_score > 0):
                await participant_repo.boost_camp_weight(db, active_session.id, winning_camp)
            await game_repo.archive_game_round(
                db,
                session_id=active_session.id,
                game_type="tug_of_war",
                summary={
                    "red_score": self._red_score,
                    "blue_score": self._blue_score,
                    "winning_camp": winning_camp,
                },
            )
            await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="tug_finish")

        elif cmd.action == "lucky_bag_start":
            self.active_game = "barrage_lucky_bag"
            self.phase = "raining"
            self._remaining_bags = cmd.bag_reward_quota
            self._bag_claimed_pids.clear()
            self._frozen_winner = None

        elif cmd.action == "freeze_barrage_draw":
            self.active_game = "barrage_lucky_bag"
            self.phase = "frozen"
            if self._barrages:
                self._frozen_winner = _RNG.choice(list(self._barrages))

        elif cmd.action == "cash_start":
            self.active_game = "cash_rush"
            self.phase = "running"
            self._cash_is_finals = cmd.cash_finals_only
            self._cash_total = 0
            self._cash_scores.clear()

        elif cmd.action == "cash_finish":
            self.active_game = "cash_rush"
            self.phase = "finished"
            ranked_cash = self._build_ranked_board(self._cash_scores)
            finalist_ids = [entry.participant_id for entry in ranked_cash[: cmd.qualify_top_n]]
            self._cash_finalist_ids = finalist_ids
            self._cash_finalist_set = set(finalist_ids)
            await game_repo.archive_game_round(
                db,
                session_id=active_session.id,
                game_type="cash_rush",
                summary={
                    "cash_total": self._cash_total,
                    "cash_is_finals": self._cash_is_finals,
                    "finalist_ids": finalist_ids,
                },
            )
            await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="cash_finish")

        elif cmd.action == "majority_push_topic" and cmd.majority_topic:
            self.active_game = "majority_vote"
            self.phase = "voting"
            self._majority_prompt = sanitize_plain_text(cmd.majority_topic.prompt)
            self._majority_options = [
                sanitize_plain_text(opt) for opt in cmd.majority_topic.options
            ]
            self._majority_votes.clear()
            self._majority_winning_option = None
            self._majority_outlier_name = None
            self._majority_outlier_option = None

        elif cmd.action == "majority_reveal":
            if self.active_game == "majority_vote" and self.phase == "voting":
                self.phase = "revealed"
                counts: Dict[int, int] = {}
                for opt_idx in self._majority_votes.values():
                    counts[opt_idx] = counts.get(opt_idx, 0) + 1

                if counts:
                    winning_option = max(counts.keys(), key=lambda idx: counts[idx])
                    self._majority_winning_option = winning_option
                    # 所有投中最高票选项的参与者累计默契总分 +1
                    for pid, voted_idx in self._majority_votes.items():
                        if voted_idx == winning_option and pid in self._participant_meta:
                            self._majority_scores[pid] = self._majority_scores.get(pid, 0) + 1

                    # 在所有票数 > 0 且非最高票的选项中捕捉最低票作为「全场显眼包」
                    non_winning = [
                        (idx, cnt)
                        for idx, cnt in counts.items()
                        if cnt > 0 and idx != winning_option
                    ]
                    if non_winning:
                        min_votes = min(cnt for _, cnt in non_winning)
                        lowest_options = [idx for idx, cnt in non_winning if cnt == min_votes]
                        outlier_option = _RNG.choice(lowest_options)
                        outlier_pids = [
                            pid
                            for pid, voted_idx in self._majority_votes.items()
                            if voted_idx == outlier_option and pid in self._participant_meta
                        ]
                        if outlier_pids:
                            chosen_pid = _RNG.choice(outlier_pids)
                            self._majority_outlier_option = outlier_option
                            self._majority_outlier_name = self._participant_meta[chosen_pid][0]

                await game_repo.archive_game_round(
                    db,
                    session_id=active_session.id,
                    game_type="majority_vote",
                    summary={
                        "prompt": self._majority_prompt,
                        "counts": counts,
                        "winning_option": self._majority_winning_option,
                        "outlier_name": self._majority_outlier_name,
                        "outlier_option": self._majority_outlier_option,
                    },
                )

        elif cmd.action == "mosaic_start" and cmd.mosaic_puzzle:
            self.active_game = "mosaic_reveal"
            self.phase = "guessing"
            self._mosaic_prompt = sanitize_plain_text(cmd.mosaic_puzzle.prompt)
            self._mosaic_puzzle_key = sanitize_plain_text(cmd.mosaic_puzzle.puzzle_key) or "coffee"
            self._mosaic_image_url = (
                sanitize_plain_text(cmd.mosaic_puzzle.image_url)
                if cmd.mosaic_puzzle.image_url
                else ""
            ) or None
            self._mosaic_options = [
                sanitize_plain_text(opt) for opt in cmd.mosaic_puzzle.options
            ]
            self._mosaic_correct_index = cmd.mosaic_puzzle.correct_index
            self._mosaic_duration_sec = cmd.mosaic_puzzle.duration_sec
            self._mosaic_started_at = time.monotonic()
            self._mosaic_answered_pids.clear()
            self._mosaic_revealed_answer = None

        elif cmd.action == "mosaic_reveal_answer":
            if self.active_game == "mosaic_reveal":
                self.phase = "revealed"
                self._mosaic_revealed_answer = self._mosaic_correct_index
                await game_repo.archive_game_round(
                    db,
                    session_id=active_session.id,
                    game_type="mosaic_reveal",
                    summary={
                        "prompt": self._mosaic_prompt,
                        "puzzle_key": self._mosaic_puzzle_key,
                        "correct_index": self._mosaic_correct_index,
                    },
                )

        return self.build_stage_state()

    def handle_quiz_answer(self, participant_id: int, option_index: int) -> bool:
        """处理一站到底观众单次点选提交（仅幸存者在答题期内首次提交有效）"""
        if self.active_game != "survivor_quiz" or self.phase != "answering":
            return False
        if participant_id not in self._survivor_ids or participant_id in self._current_answers:
            return False
        if 0 <= option_index < len(self._question_options):
            self._current_answers[participant_id] = option_index
            return True
        return False

    def handle_tug_batch(self, participant_id: int, delta: int) -> bool:
        """
        处理手机端 200ms 聚合上报的拔河增量分（对单包设置上限阈值防抓包篡改秒杀）
        """
        if self.active_game != "tug_of_war" or self.phase != "running":
            return False
        meta = self._participant_meta.get(participant_id)
        if meta is None:
            return False
        parsed_delta = int(delta)
        if parsed_delta <= 0:
            return False
        # NOTE: 人类在 200ms 窗口内正常触控上限不超过 25 次，超出部分直接截断防脚本作弊
        clamped_delta = min(parsed_delta, 25)
        camp = meta[2]
        if camp == "blue":
            self._blue_score += clamped_delta
        else:
            self._red_score += clamped_delta
        self._individual_tug_scores[participant_id] = (
            self._individual_tug_scores.get(participant_id, 0) + clamped_delta
        )
        return True

    def handle_barrage(self, participant_id: int, raw_content: str) -> Optional[BarrageItemView]:
        """净化并校验弹幕内容，写入环形队列供大屏飘屏与定格抽奖"""
        meta = self._participant_meta.get(participant_id)
        if meta is None:
            return None
        cleaned = sanitize_plain_text(raw_content)[:48]
        if not cleaned or contains_sensitive_word(cleaned):
            return None
        self._barrage_seq += 1
        item = BarrageItemView(
            barrage_id=self._barrage_seq,
            participant_id=participant_id,
            display_name=meta[0],
            content=cleaned,
        )
        self._barrages.append(item)
        return item

    def handle_grab_lucky_bag(self, participant_id: int) -> bool:
        """服务端权威判定天降福袋抢夺结果，每人每轮限中 1 次且严格控制总配额"""
        if self.active_game != "barrage_lucky_bag" or self.phase != "raining":
            return False
        if participant_id not in self._participant_meta:
            return False
        if self._remaining_bags <= 0 or participant_id in self._bag_claimed_pids:
            return False
        self._remaining_bags -= 1
        self._bag_claimed_pids.add(participant_id)
        return True

    def handle_cash_batch(self, participant_id: int, delta: int) -> bool:
        """处理疯狂数钞票 200ms 聚合上报增量，支持决赛晋级名单门槛与防作弊单包截断"""
        if self.active_game != "cash_rush" or self.phase != "running":
            return False
        if participant_id not in self._participant_meta:
            return False
        parsed_delta = int(delta)
        if parsed_delta <= 0:
            return False
        # NOTE: 决赛模式下若存在上一轮晋级名单，未晋级玩家仅可观战不可计分
        if (
            self._cash_is_finals
            and self._cash_finalist_set
            and participant_id not in self._cash_finalist_set
        ):
            return False
        clamped_delta = min(parsed_delta, 25)
        self._cash_total += clamped_delta
        self._cash_scores[participant_id] = self._cash_scores.get(participant_id, 0) + clamped_delta
        return True

    def handle_majority_vote(self, participant_id: int, option_index: int) -> bool:
        """处理心有灵犀多数派投票（每人每轮仅首次有效投票生效）"""
        if self.active_game != "majority_vote" or self.phase != "voting":
            return False
        if participant_id not in self._participant_meta:
            return False
        if participant_id in self._majority_votes:
            return False
        if 0 <= option_index < len(self._majority_options):
            self._majority_votes[participant_id] = option_index
            return True
        return False

    def handle_mosaic_guess(self, participant_id: int, option_index: int) -> Optional[int]:
        """
        处理马赛克大揭秘作答（每人每题仅首次作答有效，服务端权威计时决定得分）：
        - 答对返回 100~1000 之间的阶梯得分并累加到个人榜
        - 答错标记已作答并返回 0
        - 非法或重复提交返回 None
        """
        if self.active_game != "mosaic_reveal" or self.phase != "guessing":
            return None
        if participant_id not in self._participant_meta:
            return None
        if participant_id in self._mosaic_answered_pids:
            return None
        if not (0 <= option_index < len(self._mosaic_options)):
            return None

        self._mosaic_answered_pids.add(participant_id)
        if option_index == self._mosaic_correct_index:
            elapsed = max(0.0, time.monotonic() - self._mosaic_started_at)
            duration = max(1, self._mosaic_duration_sec)
            score = max(100, int(1000 - (elapsed / duration) * 900))
            self._mosaic_scores[participant_id] = self._mosaic_scores.get(participant_id, 0) + score
            return score
        return 0

    def _build_ranked_board(self, score_map: Dict[int, int]) -> List[LeaderboardEntry]:
        """根据内存得分字典构建按分数降序排列的排行榜"""
        board: List[LeaderboardEntry] = []
        for pid, score in score_map.items():
            meta = self._participant_meta.get(pid)
            if meta is None:
                continue
            board.append(
                LeaderboardEntry(
                    participant_id=pid,
                    display_name=meta[0],
                    group_name=meta[1],
                    score=score,
                )
            )
        board.sort(key=lambda entry: (-entry.score, entry.participant_id))
        return board

    def _compute_mosaic_progress(self) -> float:
        """依据服务端单调时钟计算马赛克清晰度进度（0.0 ~ 1.0）"""
        if self.active_game != "mosaic_reveal":
            return 0.0
        if self.phase == "revealed":
            return 1.0
        if self.phase == "guessing" and self._mosaic_started_at > 0:
            elapsed = max(0.0, time.monotonic() - self._mosaic_started_at)
            duration = max(1, self._mosaic_duration_sec)
            return round(min(1.0, elapsed / duration), 4)
        return 0.0

    def build_compact_mobile_frame(self) -> Dict[str, Any]:
        """生成 <96 Bytes 级别的手机端 1Hz 极简同步帧"""
        if self.active_game == "majority_vote":
            option_count = len(self._majority_options)
        elif self.active_game == "mosaic_reveal":
            option_count = len(self._mosaic_options)
        else:
            option_count = len(self._question_options)

        return {
            "t": "sync",
            "g": self.active_game,
            "p": self.phase,
            "sc": len(self._survivor_ids),
            "oc": option_count,
            "r": self._red_score,
            "b": self._blue_score,
            "lb": self._remaining_bags,
            "ct": self._cash_total,
            "cf": 1 if self._cash_is_finals else 0,
        }

    def build_stage_state(self) -> StageGameStateView:
        """构建大屏 15Hz 完整舞台渲染状态"""
        red_board: List[LeaderboardEntry] = []
        blue_board: List[LeaderboardEntry] = []
        for pid, score in self._individual_tug_scores.items():
            meta = self._participant_meta.get(pid)
            if meta is None:
                continue
            entry = LeaderboardEntry(
                participant_id=pid,
                display_name=meta[0],
                group_name=meta[1],
                score=score,
            )
            if meta[2] == "blue":
                blue_board.append(entry)
            else:
                red_board.append(entry)

        red_board.sort(key=lambda x: x.score, reverse=True)
        blue_board.sort(key=lambda x: x.score, reverse=True)

        option_counts: Dict[int, int] = {}
        for ans_idx in self._current_answers.values():
            option_counts[ans_idx] = option_counts.get(ans_idx, 0) + 1

        majority_counts: Dict[int, int] = {}
        for voted_idx in self._majority_votes.values():
            majority_counts[voted_idx] = majority_counts.get(voted_idx, 0) + 1

        cash_board = self._build_ranked_board(self._cash_scores)
        majority_board = self._build_ranked_board(self._majority_scores)
        mosaic_board = self._build_ranked_board(self._mosaic_scores)

        return StageGameStateView(
            active_game=self.active_game,
            phase=self.phase,
            survivor_count=len(self._survivor_ids),
            question_prompt=self._question_prompt,
            question_options=self._question_options,
            revealed_answer_index=self._revealed_answer,
            survivor_ids=sorted(self._survivor_ids),
            red_score=self._red_score,
            blue_score=self._blue_score,
            red_top5=red_board[:5],
            blue_top5=blue_board[:5],
            recent_barrages=list(self._barrages)[-15:],
            frozen_winner=self._frozen_winner,
            remaining_lucky_bags=self._remaining_bags,
            option_counts=option_counts,
            cash_total=self._cash_total,
            cash_is_finals=self._cash_is_finals,
            cash_top10=cash_board[:10],
            cash_finalist_ids=list(self._cash_finalist_ids),
            majority_prompt=self._majority_prompt,
            majority_options=self._majority_options,
            majority_counts=majority_counts,
            majority_winning_option=self._majority_winning_option,
            majority_outlier_name=self._majority_outlier_name,
            majority_outlier_option=self._majority_outlier_option,
            majority_top5=majority_board[:5],
            mosaic_prompt=self._mosaic_prompt,
            mosaic_puzzle_key=self._mosaic_puzzle_key,
            mosaic_image_url=self._mosaic_image_url,
            mosaic_options=self._mosaic_options,
            mosaic_progress=self._compute_mosaic_progress(),
            mosaic_revealed_answer=self._mosaic_revealed_answer,
            mosaic_top5=mosaic_board[:5],
        )
