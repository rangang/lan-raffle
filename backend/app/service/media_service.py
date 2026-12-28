import asyncio
import secrets
from pathlib import Path
from typing import Dict, Optional

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.service import auth_service

ALLOWED_IMAGE_EXTENSIONS: frozenset[str] = frozenset(
    {".png", ".jpg", ".jpeg", ".webp", ".gif"}
)
ALLOWED_AUDIO_EXTENSIONS: frozenset[str] = frozenset({".mp3", ".wav", ".ogg", ".m4a"})
MAX_IMAGE_UPLOAD_BYTES: int = 8 * 1024 * 1024
MAX_AUDIO_UPLOAD_BYTES: int = 20 * 1024 * 1024

logger = get_logger(__name__)


def get_max_upload_bytes(category: str) -> int:
    """
    校验媒体类别并返回允许的最大上传字节数
    """
    if category == "image":
        return MAX_IMAGE_UPLOAD_BYTES
    if category == "audio":
        return MAX_AUDIO_UPLOAD_BYTES
    raise ValueError("不支持的媒体类别，仅允许 image 或 audio")


def _matches_magic_bytes(ext: str, raw_bytes: bytes) -> bool:
    """
    校验文件头魔数（Magic Bytes），拒绝伪装扩展名的恶意文件（如 HTML/脚本伪装为 PNG/MP3）
    """
    if ext == ".png":
        return raw_bytes.startswith(b"\x89PNG\r\n\x1a\n")
    if ext in {".jpg", ".jpeg"}:
        return raw_bytes.startswith(b"\xff\xd8\xff")
    if ext == ".gif":
        return raw_bytes.startswith(b"GIF87a") or raw_bytes.startswith(b"GIF89a")
    if ext == ".webp":
        return len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP"
    if ext == ".mp3":
        if raw_bytes.startswith(b"ID3"):
            return True
        return len(raw_bytes) >= 2 and raw_bytes[0] == 0xFF and (raw_bytes[1] & 0xE0) == 0xE0
    if ext == ".wav":
        return len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WAVE"
    if ext == ".ogg":
        return raw_bytes.startswith(b"OggS")
    if ext == ".m4a":
        return len(raw_bytes) >= 12 and raw_bytes[4:8] == b"ftyp"
    return False


def _write_media_file_sync(media_dir: Path, target_path: Path, raw_bytes: bytes) -> None:
    """在工作线程中执行目录创建与媒体字节落盘，避免大文件写入阻塞事件循环"""
    media_dir.mkdir(parents=True, exist_ok=True)
    target_path.write_bytes(raw_bytes)


async def save_uploaded_media(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    category: str,
    filename: str,
    raw_bytes: bytes,
) -> Dict[str, str]:
    """
    校验本机管理权限、媒体类别、扩展名白名单、文件头魔数与体积上限，
    以密码学随机文件名异步落盘至本地离线上传目录并返回静态访问路径
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    max_bytes = get_max_upload_bytes(category)
    if not raw_bytes:
        raise ValueError("上传文件内容不能为空")
    if len(raw_bytes) > max_bytes:
        limit_mb = max_bytes // (1024 * 1024)
        raise ValueError(f"上传文件大小不能超过 {limit_mb}MB")

    ext = Path(filename).suffix.lower()
    allowed_exts = ALLOWED_IMAGE_EXTENSIONS if category == "image" else ALLOWED_AUDIO_EXTENSIONS
    if ext not in allowed_exts:
        raise ValueError(f"不支持的文件扩展名: {ext or '无后缀'}")

    if not _matches_magic_bytes(ext, raw_bytes):
        raise ValueError("文件内容与扩展名不匹配，已拒绝上传")

    media_dir = settings.resolved_media_dir
    # NOTE: 强制使用随机十六进制文件名，彻底阻断路径穿越与任意文件名覆盖风险
    safe_name = f"{secrets.token_hex(12)}{ext}"
    target_path = media_dir / safe_name
    await asyncio.to_thread(_write_media_file_sync, media_dir, target_path, raw_bytes)

    logger.info(
        "Uploaded local media saved: category=%s filename=%s size_bytes=%d",
        category,
        safe_name,
        len(raw_bytes),
    )
    return {
        "url": f"/media/{safe_name}",
        "filename": safe_name,
        "category": category,
    }
