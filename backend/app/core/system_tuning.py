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
    desired_soft = min(target_soft_limit, hard_limit) if hard_limit > 0 else target_soft_limit
    if soft_limit < desired_soft:
        try:
            resource.setrlimit(resource.RLIMIT_NOFILE, (desired_soft, hard_limit))
            soft_limit, hard_limit = resource.getrlimit(resource.RLIMIT_NOFILE)
            logger.info("Raised RLIMIT_NOFILE soft limit to %d (hard=%d)", soft_limit, hard_limit)
        except (ValueError, OSError) as exc:
            logger.warning("Could not raise RLIMIT_NOFILE to %d: %s", desired_soft, exc)
    return (soft_limit, hard_limit)
