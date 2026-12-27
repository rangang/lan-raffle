from datetime import datetime
import io
from typing import Optional

import openpyxl
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.core.sensitive_filter import mask_identifier
from app.repository import game_repo, participant_repo, raffle_repo, session_repo
from app.service import auth_service

logger = get_logger(__name__)

REPORT_FILENAME = "lan_raffle_report.xlsx"


def _format_datetime(value: Optional[datetime]) -> str:
    """将数据库时间对象格式化为人类可读时间戳字符串"""
    if value is None:
        return ""
    return value.strftime("%Y-%m-%d %H:%M:%S")


async def export_session_report_xlsx(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
) -> tuple[bytes, str]:
    """
    导出当前活动场次的全景复盘多 Sheet Excel (.xlsx) 报表（强制本机导播鉴权）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    session_obj = await session_repo.get_or_create_active_session(db)
    participants = await participant_repo.list_participants(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    game_rounds = await game_repo.list_game_rounds(db, session_obj.id)

    approved_count = sum(1 for p in participants if p.review_status == "approved")
    pending_count = sum(1 for p in participants if p.review_status == "pending")
    redeemed_count = sum(1 for win_rec, _, _ in win_rows if win_rec.status == "redeemed")
    forfeited_count = sum(1 for win_rec, _, _ in win_rows if win_rec.status == "forfeited")

    workbook = openpyxl.Workbook()

    # Sheet 1: 活动总览
    overview_sheet = workbook.active
    assert overview_sheet is not None
    overview_sheet.title = "活动总览"
    overview_sheet.append(["统计项", "数值"])
    overview_rows = [
        ("场次名称", session_obj.title),
        ("场景预设", session_obj.scene_preset),
        ("入池模式", session_obj.join_mode),
        ("总名单数", len(participants)),
        ("已入池数", approved_count),
        ("待审数", pending_count),
        ("中奖总数", len(win_rows)),
        ("已核销数", redeemed_count),
        ("缺席作废数", forfeited_count),
        ("游戏回合数", len(game_rounds)),
    ]
    for label, value in overview_rows:
        overview_sheet.append([label, value])

    # Sheet 2: 中奖与核销明细
    winners_sheet = workbook.create_sheet(title="中奖与核销明细")
    winners_sheet.append(
        [
            "记录ID",
            "奖项",
            "奖品",
            "中奖者",
            "幸运编号",
            "分组",
            "状态",
            "6位核销码",
            "中奖时间",
            "核销时间",
        ]
    )
    for win_rec, prize_tier, person in win_rows:
        winners_sheet.append(
            [
                win_rec.id,
                prize_tier.name,
                prize_tier.reward_desc,
                person.display_name,
                person.lucky_number,
                person.group_name,
                win_rec.status,
                win_rec.redemption_code,
                _format_datetime(win_rec.created_at),
                _format_datetime(win_rec.redeemed_at),
            ]
        )

    # Sheet 3: 参与者名单（标识码统一脱敏导出，防止导出件泄漏明文手机号）
    roster_sheet = workbook.create_sheet(title="参与者名单")
    roster_sheet.append(
        [
            "幸运编号",
            "姓名",
            "分组",
            "脱敏标识码",
            "阵营",
            "抽奖权重",
            "来源",
            "审核状态",
        ]
    )
    for person in participants:
        roster_sheet.append(
            [
                person.lucky_number,
                person.display_name,
                person.group_name,
                mask_identifier(person.identifier_code),
                person.camp,
                person.weight_bonus,
                person.source,
                person.review_status,
            ]
        )

    # Sheet 4: 互动游戏复盘
    games_sheet = workbook.create_sheet(title="互动游戏复盘")
    games_sheet.append(["回合ID", "游戏类型", "状态", "归档时间", "结算摘要 JSON"])
    for game_round in game_rounds:
        games_sheet.append(
            [
                game_round.id,
                game_round.game_type,
                game_round.status,
                _format_datetime(game_round.created_at),
                game_round.summary_json,
            ]
        )

    output_buffer = io.BytesIO()
    workbook.save(output_buffer)
    xlsx_bytes = output_buffer.getvalue()
    logger.info(
        "Exported session recap workbook: session_id=%d participants=%d winners=%d games=%d bytes=%d",
        session_obj.id,
        len(participants),
        len(win_rows),
        len(game_rounds),
        len(xlsx_bytes),
    )
    return xlsx_bytes, REPORT_FILENAME
