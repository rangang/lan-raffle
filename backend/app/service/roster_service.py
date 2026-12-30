import asyncio
import io
import secrets
import xml.etree.ElementTree as ET
from typing import List, Optional, Set, Tuple
from zipfile import BadZipFile

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils.exceptions import InvalidFileException
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import contains_sensitive_word, mask_identifier, sanitize_plain_text
from app.model.entities import Participant
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.participant_schema import (
    ParticipantAdminUpdateRequest,
    ParticipantAdminView,
    ParticipantApplyRequest,
    ParticipantManualAddRequest,
    ParticipantPublicView,
    ParticipantSelfUpdateRequest,
    RosterReviewRequest,
)
from app.service import auth_service

# NOTE: 串行化名单写入临界区，防止并发扫码报名或批量导入触发查重 TOCTOU 与幸运编号碰撞
_ROSTER_WRITE_LOCK = asyncio.Lock()

ROSTER_TEMPLATE_FILENAME = "roster_import_template.xlsx"
ROSTER_TEMPLATE_HEADERS: Tuple[str, str, str] = ("姓名", "分组", "标识码")
ROSTER_TEMPLATE_SAMPLE_ROWS: Tuple[Tuple[str, str, str], ...] = (
    ("张三", "研发部", "EMP001"),
    ("李四", "市场部", "13800001234"),
)


def _validate_avatar_url(raw_url: Optional[str]) -> Optional[str]:
    """校验参与者头像路径：非空时仅允许 /media/avatar_ 下的本地离线资源，拦截外链与路径穿越"""
    if raw_url is None:
        return None
    cleaned = sanitize_plain_text(raw_url)
    if not cleaned:
        return None
    if not cleaned.startswith("/media/avatar_") or ".." in cleaned or "\\" in cleaned:
        raise ValueError("头像路径非法，仅允许使用本场上传的头像资源")
    return cleaned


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
        avatar_url=entity.avatar_url,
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
    在工作线程中解析上传的 Excel (.xlsx) 名单文件，避免阻塞主事件循环
    """
    if not filename.lower().endswith(".xlsx"):
        raise ValueError("仅支持导入 Excel (.xlsx) 格式文件")

    rows_to_insert: List[Tuple[str, str, str]] = []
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


def _build_roster_template_xlsx_bytes() -> bytes:
    """
    在工作线程中生成标准名单导入 Excel (.xlsx) 模板字节流，含表头样式、示例行与填写说明页
    """
    workbook = openpyxl.Workbook()
    sheet = workbook.active
    assert sheet is not None
    sheet.title = "名单模板"

    header_font = Font(bold=True, color="1F2937")
    header_fill = PatternFill(fill_type="solid", start_color="FDE68A", end_color="FDE68A")
    header_alignment = Alignment(horizontal="center", vertical="center")

    sheet.append(list(ROSTER_TEMPLATE_HEADERS))
    for col_idx in range(1, 4):
        cell = sheet.cell(row=1, column=col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = header_alignment

    for sample_row in ROSTER_TEMPLATE_SAMPLE_ROWS:
        sheet.append(list(sample_row))

    sheet.column_dimensions["A"].width = 18
    sheet.column_dimensions["B"].width = 20
    sheet.column_dimensions["C"].width = 24
    sheet.freeze_panes = "A2"

    # NOTE: 预置标识码列为文本格式，防止用户输入手机号或带前导零工号时被 Excel 自动转为科学计数法
    for row_idx in range(2, 202):
        sheet.cell(row=row_idx, column=3).number_format = "@"

    guide_sheet = workbook.create_sheet(title="填写说明")
    guide_sheet.append(["字段/规则", "说明"])
    guide_rows = [
        ("第 1 列：姓名（必填）", "参与者姓名或昵称，最多 32 个字符；空行会被自动忽略"),
        ("第 2 列：分组（选填）", "部门、班级或分组名称，留空时默认归为「默认分组」，最多 32 个字符"),
        ("第 3 列：标识码（选填）", "工号、手机号或小票号，用于白名单免审匹配与防重，最多 32 个字符"),
        ("示例行处理", "「名单模板」工作表中的第 2~3 行为示例数据，导入前请替换为真实名单或删除"),
        ("多工作表说明", "导入时仅读取第一个工作表「名单模板」，保留本说明页不影响导入"),
    ]
    for item in guide_rows:
        guide_sheet.append(list(item))
    guide_sheet.column_dimensions["A"].width = 24
    guide_sheet.column_dimensions["B"].width = 68

    output = io.BytesIO()
    workbook.save(output)
    return output.getvalue()


async def export_roster_template(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
) -> Tuple[bytes, str]:
    """
    导出标准 Excel (.xlsx) 名单导入模板，仅允许本机导播下载
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    content = await asyncio.to_thread(_build_roster_template_xlsx_bytes)
    return content, ROSTER_TEMPLATE_FILENAME


async def import_roster_file(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    filename: str,
    raw_bytes: bytes,
) -> int:
    """
    导入 Excel (.xlsx) 名单文件进入预设池，导入完成后自动生成本地容灾快照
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
        clean_avatar_url = _validate_avatar_url(payload.avatar_url)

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
                if clean_avatar_url:
                    matched.avatar_url = clean_avatar_url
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
                avatar_url=clean_avatar_url,
            ),
        )
        return created, new_token


async def update_self_profile(
    db: AsyncSession,
    cookie_token: Optional[str],
    payload: ParticipantSelfUpdateRequest,
) -> Participant:
    """
    手机端已入池观众自助修改姓名、分组与头像（严格基于 HttpOnly Cookie 校验本人身份）
    """
    if not cookie_token:
        raise PermissionError("请先扫码加入奖池后再修改信息")

    provided_fields = payload.model_fields_set

    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        entity = await participant_repo.find_by_token(db, cookie_token)
        if entity is None or entity.session_id != active_session.id:
            raise PermissionError("当前设备未绑定有效入池凭证，请重新加入")
        if entity.review_status == "rejected":
            raise ValueError("您的入池申请未通过核验，暂不支持修改资料")

        if "display_name" in provided_fields and payload.display_name is not None:
            clean_name = sanitize_plain_text(payload.display_name)
            if not clean_name:
                raise ValueError("请输入有效的姓名或昵称")
            if contains_sensitive_word(clean_name):
                raise ValueError("输入包含不当词汇，请修改后重新提交")
            entity.display_name = clean_name[:32]

        if "group_name" in provided_fields:
            clean_group = sanitize_plain_text(payload.group_name or "") or "默认分组"
            if contains_sensitive_word(clean_group):
                raise ValueError("输入包含不当词汇，请修改后重新提交")
            entity.group_name = clean_group[:32]

        if "avatar_url" in provided_fields:
            entity.avatar_url = _validate_avatar_url(payload.avatar_url)

        return await participant_repo.save_participant(db, entity)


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


async def manual_add_participant(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: ParticipantManualAddRequest,
    online_ids: Set[int],
) -> ParticipantAdminView:
    """
    导播控制台手动新增现场嘉宾（含敏感词校验、标识码防重、自动编号与容灾快照）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    clean_name = sanitize_plain_text(payload.display_name)
    clean_group = sanitize_plain_text(payload.group_name) or "现场嘉宾"
    clean_identifier = sanitize_plain_text(payload.identifier)

    if not clean_name:
        raise ValueError("请输入有效的姓名或昵称")
    if contains_sensitive_word(clean_name) or contains_sensitive_word(clean_group):
        raise ValueError("输入包含不当词汇，请修改后重新提交")

    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        if clean_identifier:
            existing = await participant_repo.find_by_identifier(
                db,
                session_id=active_session.id,
                identifier_code=clean_identifier,
            )
            if existing is not None:
                raise ValueError("该标识码已存在于当前名单中，请勿重复添加")

        if payload.camp is not None:
            assigned_camp = payload.camp
        else:
            red_count, blue_count = await participant_repo.count_camps(db, active_session.id)
            assigned_camp = _choose_balanced_camp(red_count, blue_count)

        lucky_no = await participant_repo.next_lucky_number(db, active_session.id)
        created = await participant_repo.create_participant(
            db,
            Participant(
                session_id=active_session.id,
                lucky_number=lucky_no,
                display_name=clean_name[:32],
                group_name=clean_group[:32],
                identifier_code=clean_identifier[:64],
                camp=assigned_camp,
                source="manual",
                review_status="approved",
                weight_bonus=payload.weight_bonus,
            ),
        )

    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="roster_manual_add")
    return to_admin_view(created, online_ids)


async def update_participant(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    participant_id: int,
    payload: ParticipantAdminUpdateRequest,
    online_ids: Set[int],
) -> ParticipantAdminView:
    """
    导播控制台编辑嘉宾姓名、分组、阵营或抽奖权重
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    provided_fields = payload.model_fields_set

    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        entity = await participant_repo.get_participant(db, participant_id)
        if entity is None or entity.session_id != active_session.id:
            raise FileNotFoundError("嘉宾不存在")

        if "display_name" in provided_fields and payload.display_name is not None:
            clean_name = sanitize_plain_text(payload.display_name)
            if not clean_name:
                raise ValueError("请输入有效的姓名或昵称")
            if contains_sensitive_word(clean_name):
                raise ValueError("输入包含不当词汇，请修改后重新提交")
            entity.display_name = clean_name[:32]

        if "group_name" in provided_fields and payload.group_name is not None:
            clean_group = sanitize_plain_text(payload.group_name)
            if not clean_group:
                raise ValueError("分组名称不能为空")
            if contains_sensitive_word(clean_group):
                raise ValueError("输入包含不当词汇，请修改后重新提交")
            entity.group_name = clean_group[:32]

        if "camp" in provided_fields and payload.camp is not None:
            entity.camp = payload.camp

        if "weight_bonus" in provided_fields and payload.weight_bonus is not None:
            entity.weight_bonus = payload.weight_bonus

        updated = await participant_repo.save_participant(db, entity)

    await snapshot_repo.save_snapshot(
        db, settings.snapshot_dir, reason=f"roster_update_{participant_id}"
    )
    return to_admin_view(updated, online_ids)


async def delete_participant(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    participant_id: int,
) -> None:
    """
    从名单中踢出并删除指定嘉宾（若已有有效或已核销中奖记录则拒绝，防止中奖审计异常）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    async with _ROSTER_WRITE_LOCK:
        active_session = await session_repo.get_or_create_active_session(db)
        entity = await participant_repo.get_participant(db, participant_id)
        if entity is None or entity.session_id != active_session.id:
            raise FileNotFoundError("嘉宾不存在")

        active_win_count = await raffle_repo.count_active_wins_for_participant(db, entity.id)
        if active_win_count > 0:
            raise ValueError("该嘉宾已有中奖记录，请先弃权或保留名单")

        # NOTE: 同事务先清理已作废的历史中奖记录再删除嘉宾，保障外键完整性
        await raffle_repo.delete_forfeited_wins_for_participant(db, entity.id, commit=False)
        await participant_repo.delete_participant(db, entity, commit=True)

    await snapshot_repo.save_snapshot(
        db, settings.snapshot_dir, reason=f"roster_delete_{participant_id}"
    )
