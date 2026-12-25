from typing import AsyncGenerator, Optional
from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings


async def get_db(request: Request) -> AsyncGenerator[AsyncSession, None]:
    """从应用状态获取异步数据库会话"""
    session_factory = request.app.state.session_factory
    async with session_factory() as session:
        yield session


def get_app_settings(request: Request) -> AppSettings:
    """获取当前应用配置实例"""
    return request.app.state.settings


def extract_client_host(request: Request) -> Optional[str]:
    """提取真实 TCP 来源地址，不信任易伪造的 X-Forwarded-For 头以保障局域网本机回环边界"""
    return request.client.host if request.client else None
