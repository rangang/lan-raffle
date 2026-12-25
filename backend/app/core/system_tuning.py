import asyncio
import sys
from typing import Tuple

from app.core.logger import get_logger

logger = get_logger(__name__)


def ensure_high_file_descriptor_limit(target_soft_limit: int = 65535) -> Tuple[int, int]:
    """
    提升单进程最大打开文件句柄数，防止 macOS 默认 256 句柄在第 250 人扫码连接时崩溃
    """
    if sys.platform == "win32":
        # NOTE: Windows 启用 ProactorEventLoop 基于 IOCP 突破 select 模型 1024 句柄上限
        asyncio.set_event_loop_policy(asyncio.WindowsProactorEventLoopPolicy())
        return (target_soft_limit, target_soft_limit)

    import resource

    soft_limit, hard_limit = resource.getrlimit(resource.RLIMIT_NOFILE)
    has_finite_hard = hard_limit != resource.RLIM_INFINITY and hard_limit > 0
    desired_soft = min(target_soft_limit, hard_limit) if has_finite_hard else target_soft_limit

    # NOTE: macOS 默认 hard_limit 常为 RLIM_INFINITY，但内核 kern.maxfilesperproc 可能低于 65535，
    # 按降级阶梯依次尝试提权，避免单次 setrlimit 抛 ValueError 后停留在 256 句柄
    candidates: list[int] = []
    for raw_candidate in (desired_soft, 10240, 4096):
        capped = min(raw_candidate, hard_limit) if has_finite_hard else raw_candidate
        if capped > soft_limit and capped not in candidates:
            candidates.append(capped)
    candidates.sort(reverse=True)

    for candidate in candidates:
        try:
            resource.setrlimit(resource.RLIMIT_NOFILE, (candidate, hard_limit))
            soft_limit, hard_limit = resource.getrlimit(resource.RLIMIT_NOFILE)
            logger.info("Raised RLIMIT_NOFILE soft limit to %d (hard=%d)", soft_limit, hard_limit)
            break
        except (ValueError, OSError) as exc:
            logger.warning("Could not raise RLIMIT_NOFILE to %d: %s", candidate, exc)
    return (soft_limit, hard_limit)
