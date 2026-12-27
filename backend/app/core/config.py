import os
import secrets
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

# NOTE: 进程生命周期内若环境变量未显式提供密钥，则生成一次性高强度内存密钥，杜绝硬编码固定密码
_RUNTIME_FALLBACK_TOKEN: str = secrets.token_urlsafe(32)


@dataclass(frozen=True)
class AppSettings:
    """应用全局运行配置"""

    host: str
    port: int
    db_path: Path
    snapshot_dir: Path
    frontend_dist_dir: Path
    host_admin_token: str
    media_dir: Optional[Path] = None

    @property
    def resolved_media_dir(self) -> Path:
        """解析本地离线媒体上传存储目录，默认位于数据库同级 uploads 目录"""
        return self.media_dir or (self.db_path.parent / "uploads")


def get_settings() -> AppSettings:
    """
    从环境变量加载运行配置，所有敏感密钥均通过 os.getenv 读取
    """
    base_dir = Path(__file__).resolve().parents[2]
    data_dir = Path(os.getenv("LAN_RAFFLE_DATA_DIR", str(base_dir / "data")))
    dist_dir = Path(
        os.getenv("LAN_RAFFLE_FRONTEND_DIST", str(base_dir.parent / "frontend" / "dist"))
    )
    admin_token = os.getenv("HOST_ADMIN_TOKEN") or _RUNTIME_FALLBACK_TOKEN
    return AppSettings(
        host=os.getenv("LAN_RAFFLE_HOST", "0.0.0.0"),
        port=int(os.getenv("LAN_RAFFLE_PORT", "8765")),
        db_path=data_dir / "lan_raffle.db",
        snapshot_dir=data_dir / "snapshots",
        frontend_dist_dir=dist_dir,
        host_admin_token=admin_token,
        media_dir=data_dir / "uploads",
    )
