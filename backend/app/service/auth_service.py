import hmac
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.model.entities import Participant
from app.repository import participant_repo

# NOTE: 仅允许本机回环地址与 FastAPI TestClient 访问导播控制台敏感接口
_ALLOWED_LOOPBACK_HOSTS: frozenset[str] = frozenset({"127.0.0.1", "::1", "localhost", "testclient"})


def verify_host_admin(
    client_host: Optional[str],
    provided_token: Optional[str],
    settings: AppSettings,
) -> None:
    """
    在 service 层强制校验本机回环来源与 HOST_ADMIN_TOKEN，严防局域网接入手机越权调用导播接口
    """
    if not client_host or client_host not in _ALLOWED_LOOPBACK_HOSTS:
        raise PermissionError("Admin operation restricted to local loopback host only")
    if not provided_token or not hmac.compare_digest(provided_token, settings.host_admin_token):
        raise PermissionError("Invalid or missing host admin token")


async def resolve_participant_by_cookie(
    db: AsyncSession,
    cookie_token: Optional[str],
) -> Optional[Participant]:
    """
    根据 HttpOnly Cookie 令牌解析当前手机端绑定的参与者持久化记录
    """
    if not cookie_token:
        return None
    return await participant_repo.find_by_token(db, cookie_token)
