import asyncio
import time
from typing import List, Optional

import psutil

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.core.system_tuning import ensure_high_file_descriptor_limit
from app.model.entities import Participant
from app.schema.session_schema import BenchmarkReport, BenchmarkRequest
from app.service import auth_service
from app.service.game_engine_service import InMemoryGameEngine

logger = get_logger(__name__)


def _build_virtual_participants(count: int) -> List[Participant]:
    """
    在纯内存中构造隔离的虚拟参与者元数据列表（不写入数据库，用于压测沙箱初始化）
    """
    virtual_roster: List[Participant] = []
    for idx in range(1, count + 1):
        virtual_roster.append(
            Participant(
                id=idx,
                session_id=0,
                lucky_number=f"NO.{idx:04d}",
                display_name=f"虚拟观众{idx}",
                group_name=f"压测组{(idx % 10) + 1}",
                identifier_code="",
                camp="red" if idx % 2 == 1 else "blue",
                source="preset",
                review_status="approved",
                weight_bonus=1,
            )
        )
    return virtual_roster


async def run_virtual_audience_benchmark(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: BenchmarkRequest,
) -> BenchmarkReport:
    """
    在完全隔离的内存沙箱中并发运行虚拟观众协程压测，验证千人并发高频上报下的事件循环延迟、
    内存 RSS 与系统文件描述符软限制（绝不触碰真实活动数据与数据库）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    # NOTE: 使用两套独立的临时 InMemoryGameEngine 沙箱分别承接拔河与数钞票内存态，
    # 确保并发协程压测覆盖两大高频场景且与线上 app.state.game_engine 彻底物理隔离
    virtual_roster = _build_virtual_participants(payload.virtual_users)

    tug_sandbox = InMemoryGameEngine()
    tug_sandbox.sync_roster_cache(virtual_roster)
    tug_sandbox.active_game = "tug_of_war"
    tug_sandbox.phase = "running"

    cash_sandbox = InMemoryGameEngine()
    cash_sandbox.sync_roster_cache(virtual_roster)
    cash_sandbox.active_game = "cash_rush"
    cash_sandbox.phase = "running"

    latencies_ms: List[float] = []
    processed_messages = 0

    async def _simulate_audience(participant_id: int) -> None:
        nonlocal processed_messages
        for round_idx in range(payload.rounds_per_user):
            # NOTE: 穿插 yield 模拟真实千人并发下事件循环的协程调度切换开销
            await asyncio.sleep(0)
            op_start = time.perf_counter()
            if round_idx % 2 == 0:
                accepted = tug_sandbox.handle_tug_batch(participant_id, 5)
            else:
                accepted = cash_sandbox.handle_cash_batch(participant_id, 5)
            op_elapsed_ms = (time.perf_counter() - op_start) * 1000.0
            latencies_ms.append(op_elapsed_ms)
            if accepted:
                processed_messages += 1

    bench_start = time.perf_counter()
    await asyncio.gather(
        *(_simulate_audience(pid) for pid in range(1, payload.virtual_users + 1))
    )
    duration_ms = max((time.perf_counter() - bench_start) * 1000.0, 0.001)

    latencies_ms.sort()
    p95_index = min(len(latencies_ms) - 1, int(len(latencies_ms) * 0.95)) if latencies_ms else 0
    p95_latency_ms = round(latencies_ms[p95_index], 4) if latencies_ms else 0.0
    throughput_msg_per_sec = round(processed_messages / (duration_ms / 1000.0), 2)

    rss_memory_mb = round(psutil.Process().memory_info().rss / (1024 * 1024), 2)
    fd_soft_limit, _ = ensure_high_file_descriptor_limit()

    latency_ok = p95_latency_ms < 50.0
    fd_ok = fd_soft_limit >= payload.virtual_users
    passed = latency_ok and fd_ok

    notes: List[str] = [
        (
            f"隔离沙箱模拟 {payload.virtual_users} 名虚拟观众并发上报 {processed_messages} 条"
            f"拔河/数钞票增量包，总耗时 {duration_ms:.2f} ms，吞吐 {throughput_msg_per_sec:.2f} msg/s。"
        ),
        (
            f"单包处理 P95 延迟 {p95_latency_ms:.4f} ms（阈值 < 50.0 ms：{'通过' if latency_ok else '超限'}）。"
        ),
        (
            f"当前进程 RSS 内存 {rss_memory_mb:.2f} MB，文件句柄软限制 {fd_soft_limit}"
            f"（需 >= {payload.virtual_users}：{'通过' if fd_ok else '不足，建议调高 ulimit -n'}）。"
        ),
    ]

    logger.info(
        "Virtual audience benchmark finished: users=%d messages=%d duration_ms=%.2f "
        "throughput=%.2f p95_ms=%.4f rss_mb=%.2f fd_soft=%d passed=%s",
        payload.virtual_users,
        processed_messages,
        duration_ms,
        throughput_msg_per_sec,
        p95_latency_ms,
        rss_memory_mb,
        fd_soft_limit,
        passed,
    )

    return BenchmarkReport(
        virtual_users=payload.virtual_users,
        total_messages=processed_messages,
        duration_ms=round(duration_ms, 2),
        throughput_msg_per_sec=throughput_msg_per_sec,
        p95_latency_ms=p95_latency_ms,
        rss_memory_mb=rss_memory_mb,
        fd_soft_limit=fd_soft_limit,
        passed=passed,
        notes=notes,
    )
