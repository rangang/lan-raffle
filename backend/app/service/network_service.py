import ipaddress
import socket
from typing import List, Optional

import psutil

from app.schema.session_schema import NetworkHealthReport, NetworkInterfaceInfo

# NOTE: 过滤容器、VPN 隧道及虚拟机桥接网卡，避免大屏二维码生成手机无法访问的本机虚拟网段
_IGNORED_IFACE_PREFIXES: tuple[str, ...] = (
    "lo",
    "utun",
    "tun",
    "tap",
    "docker",
    "br-",
    "veth",
    "vmnet",
    "vboxnet",
    "awdl",
    "llw",
    "bridge",
)

_WIRELESS_HINTS: tuple[str, ...] = ("wlan", "wi-fi", "wifi", "airport")


def calculate_usable_hosts(netmask: str) -> int:
    """
    根据 IPv4 子网掩码计算可用主机 IP 容量
    """
    network = ipaddress.IPv4Network(f"0.0.0.0/{netmask}", strict=False)
    if network.prefixlen >= 31:
        return 1
    return max(0, network.num_addresses - 2)


def _guess_is_wireless(iface_name: str) -> bool:
    """
    根据网卡名称启发式判断是否为无线网卡
    """
    lowered = iface_name.lower()
    if any(hint in lowered for hint in _WIRELESS_HINTS):
        return True
    # NOTE: macOS 默认内置 Wi-Fi 通常为 en0，外接 Type-C 千兆有线网卡通常为 en4/en5+
    return lowered == "en0"


def list_lan_interfaces() -> List[NetworkInterfaceInfo]:
    """
    枚举本机处于激活状态的私有局域网 IPv4 网卡列表（优先排序有线网卡）
    """
    stats_map = psutil.net_if_stats()
    addrs_map = psutil.net_if_addrs()
    results: List[NetworkInterfaceInfo] = []

    for iface_name, addr_list in addrs_map.items():
        lowered = iface_name.lower()
        if lowered.startswith(_IGNORED_IFACE_PREFIXES):
            continue
        iface_stat = stats_map.get(iface_name)
        if iface_stat is not None and not iface_stat.isup:
            continue

        for snic in addr_list:
            if snic.family != socket.AF_INET or not snic.address or not snic.netmask:
                continue
            try:
                ip_obj = ipaddress.IPv4Address(snic.address)
                if ip_obj.is_loopback or ip_obj.is_link_local:
                    continue
                network = ipaddress.IPv4Network(f"0.0.0.0/{snic.netmask}", strict=False)
                usable_hosts = calculate_usable_hosts(snic.netmask)
            except (ipaddress.AddressValueError, ipaddress.NetmaskValueError, ValueError):
                continue
            results.append(
                NetworkInterfaceInfo(
                    name=iface_name,
                    ip=snic.address,
                    netmask=snic.netmask,
                    cidr_prefix=network.prefixlen,
                    usable_hosts=usable_hosts,
                    is_wireless=_guess_is_wireless(iface_name),
                )
            )

    results.sort(key=lambda item: (item.is_wireless, -item.usable_hosts))
    return results


def evaluate_lan_health(selected: NetworkInterfaceInfo, expected_capacity: int) -> List[str]:
    """
    校验当前所选网卡的子网掩码与物理介质是否满足现场目标人数要求
    """
    warnings: List[str] = []
    if selected.usable_hosts < expected_capacity:
        warnings.append(
            f"当前子网掩码 /{selected.cidr_prefix} ({selected.netmask}) 最多仅可分配 "
            f"{selected.usable_hosts} 个 IP，低于预计人数 {expected_capacity} 人！"
            "500~1000 人大型会场请将路由器 DHCP 子网掩码扩充至 255.255.252.0 (/22)。"
        )
    if expected_capacity >= 300 and selected.is_wireless:
        warnings.append(
            f"检测到主机当前使用无线网卡 ({selected.name}: {selected.ip})。"
            "百人/千人会场强烈建议主办方电脑插千兆网线直连核心交换机，把无线空口留给观众并规避 AP 隔离。"
        )
    return warnings


def build_network_health_report(
    port: int,
    expected_capacity: int,
    preferred_ip: Optional[str] = None,
) -> NetworkHealthReport:
    """
    生成供导播控制台和大屏二维码使用的局域网连接体检报告
    """
    interfaces = list_lan_interfaces()
    if not interfaces:
        fallback = NetworkInterfaceInfo(
            name="loopback",
            ip="127.0.0.1",
            netmask="255.0.0.0",
            cidr_prefix=8,
            usable_hosts=1,
            is_wireless=False,
        )
        return NetworkHealthReport(
            interfaces=[fallback],
            selected_ip="127.0.0.1",
            join_url=f"http://127.0.0.1:{port}/#/m",
            warnings=["未检测到活动的局域网连接，请连接现场路由器或交换机。"],
        )

    selected = next((item for item in interfaces if item.ip == preferred_ip), interfaces[0])
    warnings = evaluate_lan_health(selected=selected, expected_capacity=expected_capacity)
    return NetworkHealthReport(
        interfaces=interfaces,
        selected_ip=selected.ip,
        join_url=f"http://{selected.ip}:{port}/#/m",
        warnings=warnings,
    )
