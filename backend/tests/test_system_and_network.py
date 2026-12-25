from app.core.sensitive_filter import contains_sensitive_word, mask_identifier, sanitize_plain_text
from app.core.system_tuning import ensure_high_file_descriptor_limit
from app.schema.session_schema import NetworkInterfaceInfo
from app.service.network_service import calculate_usable_hosts, evaluate_lan_health


def test_ensure_high_file_descriptor_limit_returns_positive_limit() -> None:
    soft_limit, hard_limit = ensure_high_file_descriptor_limit(target_soft_limit=8192)
    assert soft_limit >= 256
    assert hard_limit >= soft_limit


def test_sensitive_filter_and_identifier_masking() -> None:
    assert contains_sensitive_word("我是管理员赌博测试") is True
    assert contains_sensitive_word("技术部张伟") is False
    assert sanitize_plain_text("  <b>王小明</b>\x00  ") == "王小明"
    assert mask_identifier("13812345678") == "138****5678"
    assert mask_identifier("EMP9527") == "EM***27"
    assert mask_identifier("") == ""
    assert mask_identifier("   ") == ""
    assert mask_identifier("A") == "A**"
    assert mask_identifier("AB") == "A**"
    assert mask_identifier("12345") == "1***5"


def test_subnet_capacity_and_500_people_warning() -> None:
    assert calculate_usable_hosts("255.255.255.0") == 254
    assert calculate_usable_hosts("255.255.252.0") == 1022

    wifi_24_iface = NetworkInterfaceInfo(
        name="en0",
        ip="192.168.1.100",
        netmask="255.255.255.0",
        cidr_prefix=24,
        usable_hosts=254,
        is_wireless=True,
    )
    warnings = evaluate_lan_health(selected=wifi_24_iface, expected_capacity=800)
    assert any("/22" in item for item in warnings)
    assert any("千兆网线" in item for item in warnings)

    wired_22_iface = NetworkInterfaceInfo(
        name="en5",
        ip="192.168.0.10",
        netmask="255.255.252.0",
        cidr_prefix=22,
        usable_hosts=1022,
        is_wireless=False,
    )
    assert evaluate_lan_health(selected=wired_22_iface, expected_capacity=800) == []
