import asyncio
from datetime import datetime
import io
from typing import Any, List, Optional, Tuple

import openpyxl
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.core.sensitive_filter import mask_identifier
from app.repository import game_repo, participant_repo, raffle_repo, session_repo
from app.service import auth_service

logger = get_logger(__name__)

REPORT_FILENAME = "lan_raffle_report.xlsx"
# NOTE: Excel/WPS 公式注入危险前导字符集合（DDE / Formula Injection）
_EXCEL_FORMULA_PREFIXES: tuple[str, ...] = ("=", "+", "-", "@", "\t", "\r")


def _sanitize_excel_cell(value: object) -> object:
    """
    对写入 Excel 单元格的文本执行公式注入防护：
    若字符串以 =, +, -, @, \\t, \\r 开头，前置单引号转义为纯文本
    """
    if isinstance(value, str) and value.startswith(_EXCEL_FORMULA_PREFIXES):
        return f"'{value}"
    return value


def _format_datetime(value: Optional[datetime]) -> str:
    """将数据库时间对象格式化为人类可读时间戳字符串"""
    if value is None:
        return ""
    return value.strftime("%Y-%m-%d %H:%M:%S")


def _build_report_workbook_bytes(
    overview_rows: List[Tuple[str, Any]],
    winner_rows: List[List[Any]],
    roster_rows: List[List[Any]],
    game_rows: List[List[Any]],
) -> bytes:
    """在工作线程中组装多 Sheet Excel 报表字节流，避免 openpyxl 同步压缩阻塞事件循环"""
    workbook = openpyxl.Workbook()

    # Sheet 1: 活动总览
    overview_sheet = workbook.active
    assert overview_sheet is not None
    overview_sheet.title = "活动总览"
    overview_sheet.append(["统计项", "数值"])
    for label, value in overview_rows:
        overview_sheet.append([_sanitize_excel_cell(label), _sanitize_excel_cell(value)])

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
    for row in winner_rows:
        winners_sheet.append([_sanitize_excel_cell(cell) for cell in row])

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
    for row in roster_rows:
        roster_sheet.append([_sanitize_excel_cell(cell) for cell in row])

    # Sheet 4: 互动游戏复盘
    games_sheet = workbook.create_sheet(title="互动游戏复盘")
    games_sheet.append(["回合ID", "游戏类型", "状态", "归档时间", "结算摘要 JSON"])
    for row in game_rows:
        games_sheet.append([_sanitize_excel_cell(cell) for cell in row])

    output_buffer = io.BytesIO()
    workbook.save(output_buffer)
    return output_buffer.getvalue()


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

    overview_rows: List[Tuple[str, Any]] = [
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
    winner_rows: List[List[Any]] = [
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
        for win_rec, prize_tier, person in win_rows
    ]
    roster_rows: List[List[Any]] = [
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
        for person in participants
    ]
    game_rows: List[List[Any]] = [
        [
            game_round.id,
            game_round.game_type,
            game_round.status,
            _format_datetime(game_round.created_at),
            game_round.summary_json,
        ]
        for game_round in game_rounds
    ]

    xlsx_bytes = await asyncio.to_thread(
        _build_report_workbook_bytes,
        overview_rows,
        winner_rows,
        roster_rows,
        game_rows,
    )
    logger.info(
        "Exported session recap workbook: session_id=%d participants=%d winners=%d games=%d bytes=%d",
        session_obj.id,
        len(participants),
        len(win_rows),
        len(game_rounds),
        len(xlsx_bytes),
    )
    return xlsx_bytes, REPORT_FILENAME
