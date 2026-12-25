from collections import deque
import secrets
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

    def build_compact_mobile_frame(self) -> Dict[str, Any]:
        """生成 <64 Bytes 级别的手机端 1Hz 极简同步帧"""
        return {
            "t": "sync",
            "g": self.active_game,
            "p": self.phase,
            "sc": len(self._survivor_ids),
            "oc": len(self._question_options),
            "r": self._red_score,
            "b": self._blue_score,
            "lb": self._remaining_bags,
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
        )
