import asyncio
import csv
import io
import secrets
import xml.etree.ElementTree as ET
from typing import List, Optional, Set, Tuple
from zipfile import BadZipFile

import openpyxl
from openpyxl.utils.exceptions import InvalidFileException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import contains_sensitive_word, mask_identifier, sanitize_plain_text
from app.model.entities import Participant
from app.repository import participant_repo, session_repo, snapshot_repo
from app.schema.participant_schema import (
    ParticipantAdminView,
    ParticipantApplyRequest,
    ParticipantPublicView,
    RosterReviewRequest,
)
from app.service import auth_service

# NOTE: 串行化名单写入临界区，防止并发扫码报名或批量导入触发查重 TOCTOU 与幸运编号碰撞
_ROSTER_WRITE_LOCK = asyncio.Lock()


def to_public_view(entity: Participant, online_ids: Set[int]) -> ParticipantPublicView:
    """转换为大屏与手机端公开脱敏视图"""
    return ParticipantPublicView(
        id=entity.id,
        lucky_number=entity.lucky_number,
        display_name=entity.display_name,
        group_name=entity.group_name,
        masked_identifier=mask_identifier(entity.identifier_code),
        camp="blue" if entity.camp == "blue" else "red",
        review_status=entity.review_status,  # type: ignore[arg-type]
        weight_bonus=entity.weight_bonus,
        is_online=entity.id in online_ids,
    )


def to_admin_view(entity: Participant, online_ids: Set[int]) -> ParticipantAdminView:
    """转换为导播控制台完整管理视图"""
    pub = to_public_view(entity, online_ids)
    return ParticipantAdminView(
        **pub.model_dump(),
        raw_identifier=entity.identifier_code,
        source=entity.source,
    )


def _choose_balanced_camp(red_count: int, blue_count: int) -> str:
    """按当前人数均衡分配红蓝阵营，确保互动拔河人数大体对等"""
    return "red" if red_count <= blue_count else "blue"


def _parse_lucky_sequence(lucky_number: str) -> int:
    """从幸运编号（如 NO.0001）中解析当前递增整数序号"""
    return int(lucky_number.split(".")[-1])


def _parse_roster_bytes(filename: str, raw_bytes: bytes) -> List[Tuple[str, str, str]]:
    """
    在工作线程中解析上传的 CSV 或 Excel (.xlsx) 名单文件，避免阻塞主事件循环
    """
    rows_to_insert: List[Tuple[str, str, str]] = []

    if filename.lower().endswith(".csv"):
        # NOTE: Python 3.11+ 的 csv.reader 不再默认拒绝 NUL 字节，显式拦截以防二进制文件伪装 CSV 导入
        if b"\x00" in raw_bytes:
            raise ValueError("无法解析上传的表格文件")
        try:
            text = raw_bytes.decode("utf-8-sig", errors="replace")
            reader = csv.reader(io.StringIO(text))
            for idx, row in enumerate(reader):
                if not row:
                    continue
                first_col = sanitize_plain_text(str(row[0]))
                if idx == 0 and first_col.lower() in {"姓名", "昵称", "name", "display_name"}:
                    continue
                group_col = (
                    sanitize_plain_text(str(row[1])) if len(row) > 1 and row[1] else "默认分组"
                )
                id_col = sanitize_plain_text(str(row[2])) if len(row) > 2 and row[2] else ""
                if first_col:
                    rows_to_insert.append((first_col, group_col or "默认分组", id_col))
        except csv.Error as exc:
            raise ValueError("无法解析上传的表格文件") from exc
    else:
        workbook: Optional[openpyxl.Workbook] = None
        try:
            workbook = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
            sheet = workbook.active
            if sheet is not None:
                for idx, row in enumerate(sheet.iter_rows(values_only=True)):
                    if not row or row[0] is None:
                        continue
                    first_col = sanitize_plain_text(str(row[0]))
                    if idx == 0 and first_col.lower() in {"姓名", "昵称", "name", "display_name"}:
                        continue
                    group_col = (
                        sanitize_plain_text(str(row[1]))
                        if len(row) > 1 and row[1] is not None
                        else "默认分组"
                    )
                    id_col = (
                        sanitize_plain_text(str(row[2]))
                        if len(row) > 2 and row[2] is not None
                        else ""
                    )
                    if first_col:
                        rows_to_insert.append((first_col, group_col or "默认分组", id_col))
        except (InvalidFileException, BadZipFile, ValueError, KeyError, OSError, ET.ParseError) as exc:
            raise ValueError("无法解析上传的表格文件") from exc
        finally:
            if workbook is not None:
                workbook.close()

    return rows_to_insert


async def import_roster_file(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    filename: str,
    raw_bytes: bytes,
) -> int:
    """
    导入 Excel (.xlsx) 或 CSV 名单文件进入预设池，导入完成后自动生成本地容灾快照
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    rows_to_insert = await asyncio.to_thread(_parse_roster_bytes, filename, raw_bytes)

    if not rows_to_insert:
        return 0

    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        red_count, blue_count = await participant_repo.count_camps(db, active_session.id)
        default_status = (
            "pre_imported" if active_session.join_mode == "whitelist_or_apply" else "approved"
        )

        # NOTE: 批量导入时一次性查询起始幸运编号后在内存中递增，避免逐行触发全表查询
        start_lucky_no = await participant_repo.next_lucky_number(db, active_session.id)
        next_seq = _parse_lucky_sequence(start_lucky_no)

        imported_count = 0
        for offset, (name_val, group_val, code_val) in enumerate(rows_to_insert):
            lucky_no = f"NO.{next_seq + offset:04d}"
            camp = _choose_balanced_camp(red_count, blue_count)
            if camp == "red":
                red_count += 1
            else:
                blue_count += 1
            entity = Participant(
                session_id=active_session.id,
                lucky_number=lucky_no,
                display_name=name_val[:32],
                group_name=group_val[:32],
                identifier_code=code_val[:32],
                camp=camp,
                source="preset",
                review_status=default_status,
            )
            db.add(entity)
            imported_count += 1

        await db.commit()
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="roster_import")
    return imported_count


async def has_valid_participant_token(
    db: AsyncSession,
    cookie_token: Optional[str],
) -> bool:
    """
    判断手机端携带的 Cookie 令牌是否对应当前活跃场次的已绑定参与者
    """
    if not cookie_token:
        return False
    active_session = await session_repo.get_or_create_active_session(db)
    existing = await participant_repo.find_by_token(db, cookie_token)
    return existing is not None and existing.session_id == active_session.id


async def apply_to_pool(
    db: AsyncSession,
    payload: ParticipantApplyRequest,
    existing_cookie_token: Optional[str],
) -> Tuple[Participant, str]:
    """
    处理手机端主动扫码入池申请（内置 Cookie 设备防重刷、敏感词过滤、临界区互斥锁及三种入池审核流转）
    """
    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)

        if existing_cookie_token:
            existing = await participant_repo.find_by_token(db, existing_cookie_token)
            if existing is not None and existing.session_id == active_session.id:
                return existing, existing_cookie_token

        if not active_session.allow_join:
            raise ValueError("当前入池通道已关闭")

        if active_session.entry_pin:
            if (payload.entry_pin or "").strip() != active_session.entry_pin:
                raise ValueError("入场 4 位 PIN 口令不正确")

        clean_name = sanitize_plain_text(payload.display_name)
        clean_group = sanitize_plain_text(payload.group_name) or "默认分组"
        clean_code = sanitize_plain_text(payload.identifier_code)

        if not clean_name:
            raise ValueError("请输入有效的姓名或昵称")
        if contains_sensitive_word(clean_name) or contains_sensitive_word(clean_group):
            raise ValueError("输入包含不当词汇，请修改后重新提交")

        new_token = secrets.token_urlsafe(24)

        if active_session.join_mode == "whitelist_or_apply":
            matched = await participant_repo.find_preset_whitelist_match(
                db,
                session_id=active_session.id,
                display_name=clean_name,
                identifier_code=clean_code,
            )
            if matched is not None and matched.session_token is None:
                matched.session_token = new_token
                matched.review_status = "approved"
                await db.commit()
                await db.refresh(matched)
                return matched, new_token
            initial_status = "pending"
        elif active_session.join_mode == "manual_review":
            initial_status = "pending"
        else:
            initial_status = "approved"

        # NOTE: 门店防刷校验，防止同一小票号/标识码被多台手机并发或重复占用刷号
        if clean_code:
            occupied = await participant_repo.find_occupied_identifier(
                db,
                session_id=active_session.id,
                identifier_code=clean_code,
            )
            if occupied is not None:
                raise ValueError("该小票号或标识码已被其他设备使用，请勿重复提交")

        red_count, blue_count = await participant_repo.count_camps(db, active_session.id)
        camp = _choose_balanced_camp(red_count, blue_count)
        lucky_no = await participant_repo.next_lucky_number(db, active_session.id)

        created = await participant_repo.create_participant(
            db,
            Participant(
                session_id=active_session.id,
                lucky_number=lucky_no,
                display_name=clean_name,
                group_name=clean_group,
                identifier_code=clean_code,
                camp=camp,
                source="applied",
                review_status=initial_status,
                session_token=new_token,
            ),
        )
        return created, new_token


async def review_applications(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RosterReviewRequest,
) -> int:
    """
    导播或店员在控制台一键通过/驳回入池申请
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    target_status = "approved" if payload.approve else "rejected"
    updated = await participant_repo.batch_update_review_status(
        db,
        session_id=active_session.id,
        participant_ids=payload.participant_ids,
        new_status=target_status,
    )
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="roster_review")
    return updated
