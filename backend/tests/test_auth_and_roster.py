import io
import openpyxl
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.repository import session_repo, snapshot_repo
from app.schema.participant_schema import ParticipantApplyRequest, RosterReviewRequest
from app.schema.session_schema import SessionUpdateRequest
from app.service import auth_service, roster_service


def test_host_admin_verification_blocks_lan_ip_and_bad_token(test_settings: AppSettings) -> None:
    """验证导播管理鉴权拦截非回环 IP 与错误 Token，并放行合法本机请求"""
    with pytest.raises(PermissionError, match="loopback"):
        auth_service.verify_host_admin(
            client_host="192.168.1.66",
            provided_token=test_settings.host_admin_token,
            settings=test_settings,
        )

    with pytest.raises(PermissionError, match="token"):
        auth_service.verify_host_admin(
            client_host="127.0.0.1",
            provided_token="wrong-token",
            settings=test_settings,
        )

    auth_service.verify_host_admin(
        client_host="127.0.0.1",
        provided_token=test_settings.host_admin_token,
        settings=test_settings,
    )


async def test_excel_import_whitelist_activation_and_manual_review(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证 Excel 导入、PIN 校验、敏感词拦截、白名单免审激活、Cookie 幂等防重刷与人工审核"""
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["姓名", "分组", "标识码"])
    ws.append(["林晓峰", "研发中心", "EMP001"])
    ws.append(["陈语桐", "产品设计", "EMP002"])
    buf = io.BytesIO()
    wb.save(buf)

    imported = await roster_service.import_roster_file(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        filename="staff.xlsx",
        raw_bytes=buf.getvalue(),
    )
    assert imported == 2

    active_session = await session_repo.get_or_create_active_session(db_session)
    await session_repo.update_active_session(
        db_session,
        active_session,
        SessionUpdateRequest(
            title="公司年会",
            scene_preset="annual_party",
            join_mode="whitelist_or_apply",
            entry_pin="8866",
            expected_capacity=300,
            allow_join=True,
        ),
    )

    with pytest.raises(ValueError, match="PIN"):
        await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name="林晓峰",
                group_name="研发中心",
                identifier_code="EMP001",
                entry_pin="0000",
            ),
            existing_cookie_token=None,
        )

    with pytest.raises(ValueError, match="不当词汇"):
        await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name="赌博推广账号",
                group_name="外部嘉宾",
                identifier_code="SPAM01",
                entry_pin="8866",
            ),
            existing_cookie_token=None,
        )

    matched_p, token1 = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="林晓峰",
            group_name="研发中心",
            identifier_code="EMP001",
            entry_pin="8866",
        ),
        existing_cookie_token=None,
    )
    assert matched_p.review_status == "approved"
    assert matched_p.lucky_number == "NO.0001"

    # NOTE: 同一手机携带 Cookie 再次提交应幂等返回已有身份，防止单台手机反复刷号
    same_p, token1_again = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="另一个名字",
            group_name="研发中心",
            identifier_code="EMP999",
            entry_pin="8866",
        ),
        existing_cookie_token=token1,
    )
    assert same_p.id == matched_p.id
    assert token1_again == token1

    # NOTE: 白名单中存在带标识码的"陈语桐 (EMP002)"，提交空标识码不得免审冒领，必须进入待审核队列
    imposter_p, _ = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="陈语桐",
            group_name="产品设计",
            identifier_code="",
            entry_pin="8866",
        ),
        existing_cookie_token=None,
    )
    assert imposter_p.review_status == "pending"

    guest_p, _ = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="现场特邀嘉宾",
            group_name="外部嘉宾",
            identifier_code="13900008888",
            entry_pin="8866",
        ),
        existing_cookie_token=None,
    )
    assert guest_p.review_status == "pending"
    assert guest_p.lucky_number == "NO.0004"

    reviewed_count = await roster_service.review_applications(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RosterReviewRequest(participant_ids=[guest_p.id], approve=True),
    )
    assert reviewed_count == 1

    snapshots = snapshot_repo.list_snapshots(test_settings.snapshot_dir)
    assert len(snapshots) >= 2


async def test_import_roster_file_rejects_corrupted_xlsx_and_non_xlsx(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证上传损坏的 Excel 或非 .xlsx 文件时抛出明确的中文 ValueError"""
    with pytest.raises(ValueError, match="无法解析上传的表格文件"):
        await roster_service.import_roster_file(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            filename="corrupted.xlsx",
            raw_bytes=b"not-a-valid-xlsx-binary-content",
        )

    with pytest.raises(ValueError, match="仅支持导入 Excel"):
        await roster_service.import_roster_file(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            filename="roster.csv",
            raw_bytes=b"name,group,code\nAlice,Dev,EMP01\n",
        )


async def test_export_roster_template_xlsx_roundtrip(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    """验证导出 Excel 名单模板的鉴权、结构完整性，且导出的模板可直接回传导入"""
    with pytest.raises(PermissionError, match="loopback"):
        await roster_service.export_roster_template(
            settings=test_settings,
            client_host="192.168.1.99",
            admin_token=test_settings.host_admin_token,
        )

    xlsx_bytes, xlsx_name = await roster_service.export_roster_template(
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
    )
    assert xlsx_name == "roster_import_template.xlsx"

    wb = openpyxl.load_workbook(io.BytesIO(xlsx_bytes), data_only=True)
    try:
        assert wb.sheetnames == ["名单模板", "填写说明"]
        tpl_sheet = wb["名单模板"]
        rows = list(tpl_sheet.iter_rows(values_only=True))
        assert rows[0] == ("姓名", "分组", "标识码")
        assert len(rows) >= 3
        assert tpl_sheet.cell(row=2, column=3).number_format == "@"
    finally:
        wb.close()

    imported_xlsx = await roster_service.import_roster_file(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        filename=xlsx_name,
        raw_bytes=xlsx_bytes,
    )
    assert imported_xlsx == len(roster_service.ROSTER_TEMPLATE_SAMPLE_ROWS)
