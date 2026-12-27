from collections import deque
import time
from typing import Deque, Dict


class SlidingWindowRateLimiter:
    """
    轻量级内存滑动窗口限流器，基于单调时钟统计各来源键在时间窗口内的请求频次，
    并自动回收过期空键以防止长时间运行引发内存增长
    """

    def __init__(self, max_requests: int = 5, window_seconds: float = 60.0) -> None:
        if max_requests <= 0:
            raise ValueError("max_requests 必须大于 0")
        if window_seconds <= 0:
            raise ValueError("window_seconds 必须大于 0")
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._buckets: Dict[str, Deque[float]] = {}

    def _evict_expired(self, now: float) -> None:
        """清理所有已超出滑动窗口的时间戳，并移除空队列键"""
        cutoff = now - self._window_seconds
        empty_keys = []
        for bucket_key, timestamps in self._buckets.items():
            while timestamps and timestamps[0] <= cutoff:
                timestamps.popleft()
            if not timestamps:
                empty_keys.append(bucket_key)
        for bucket_key in empty_keys:
            del self._buckets[bucket_key]

    def allow(self, key: str) -> bool:
        """
        检查当前 key 是否允许放行；若窗口内请求数已达上限则返回 False，否则记录本次请求并返回 True
        """
        now = time.monotonic()
        self._evict_expired(now)

        bucket = self._buckets.get(key)
        if bucket is not None and len(bucket) >= self._max_requests:
            return False

        if bucket is None:
            bucket = deque()
            self._buckets[key] = bucket
        bucket.append(now)
        return True
