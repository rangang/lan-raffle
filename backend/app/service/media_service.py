import asyncio
import re
import secrets
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.core.config import AppSettings
from app.core.logger import get_logger
from app.service import auth_service

ALLOWED_IMAGE_EXTENSIONS: frozenset[str] = frozenset(
    {".png", ".jpg", ".jpeg", ".webp", ".gif"}
)
ALLOWED_AVATAR_EXTENSIONS: frozenset[str] = frozenset({".png", ".jpg", ".jpeg", ".webp"})
ALLOWED_AUDIO_EXTENSIONS: frozenset[str] = frozenset({".mp3", ".wav", ".ogg", ".m4a"})
MAX_IMAGE_UPLOAD_BYTES: int = 8 * 1024 * 1024
MAX_AVATAR_UPLOAD_BYTES: int = 2 * 1024 * 1024
MAX_AUDIO_UPLOAD_BYTES: int = 20 * 1024 * 1024
AVATAR_FILENAME_PREFIX: str = "avatar_"
# NOTE: 严格限制可删除媒体文件名字符集，杜绝路径穿越与特殊控制字符
_SAFE_MEDIA_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$")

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


async def save_participant_avatar(
    settings: AppSettings,
    filename: str,
    raw_bytes: bytes,
) -> Dict[str, str]:
    """
    校验手机端观众上传的头像图片（扩展名白名单、魔数与 2MB 体积上限），
    以 avatar_ 前缀的密码学随机文件名异步落盘并返回离线静态访问路径
    """
    if not raw_bytes:
        raise ValueError("上传头像内容不能为空")
    if len(raw_bytes) > MAX_AVATAR_UPLOAD_BYTES:
        raise ValueError("头像文件大小不能超过 2MB")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_AVATAR_EXTENSIONS:
        raise ValueError("仅支持 PNG / JPG / WebP 格式头像图片")

    if not _matches_magic_bytes(ext, raw_bytes):
        raise ValueError("头像文件内容与扩展名不匹配，已拒绝上传")

    media_dir = settings.resolved_media_dir
    # NOTE: 强制使用 avatar_ 前缀 + 随机十六进制文件名，与导播品牌素材物理区分并阻断路径穿越
    safe_name = f"{AVATAR_FILENAME_PREFIX}{secrets.token_hex(12)}{ext}"
    target_path = media_dir / safe_name
    await asyncio.to_thread(_write_media_file_sync, media_dir, target_path, raw_bytes)

    logger.info(
        "Participant avatar saved: filename=%s size_bytes=%d",
        safe_name,
        len(raw_bytes),
    )
    return {
        "url": f"/media/{safe_name}",
        "filename": safe_name,
    }


def _scan_media_dir_sync(media_dir: Path) -> List[Dict[str, Any]]:
    """在工作线程中扫描本地上传目录并按修改时间倒序构建媒体清单"""
    if not media_dir.exists() or not media_dir.is_dir():
        return []

    entries: List[Tuple[int, str, Dict[str, Any]]] = []
    for item in media_dir.iterdir():
        if not item.is_file():
            continue
        # NOTE: 观众扫码上传的头像不混入导播品牌素材库列表，避免大场次活动素材面板被刷屏
        if item.name.startswith(AVATAR_FILENAME_PREFIX):
            continue
        ext = item.suffix.lower()
        if ext in ALLOWED_IMAGE_EXTENSIONS:
            category = "image"
        elif ext in ALLOWED_AUDIO_EXTENSIONS:
            category = "audio"
        else:
            continue
        stat = item.stat()
        entries.append(
            (
                stat.st_mtime_ns,
                item.name,
                {
                    "filename": item.name,
                    "url": f"/media/{item.name}",
                    "size_bytes": int(stat.st_size),
                    "category": category,
                },
            )
        )

    entries.sort(key=lambda pair: (pair[0], pair[1]), reverse=True)
    return [entry[2] for entry in entries]


async def list_uploaded_media(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
) -> Dict[str, List[Dict[str, Any]]]:
    """
    列出当前已上传的离线图片/音频媒体资源（按修改时间倒序）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    items = await asyncio.to_thread(_scan_media_dir_sync, settings.resolved_media_dir)
    return {"items": items}


def _delete_media_file_sync(media_dir: Path, safe_filename: str) -> None:
    """在工作线程中二次校验真实路径边界并删除目标媒体文件"""
    resolved_dir = media_dir.resolve()
    target_path = (media_dir / safe_filename).resolve()
    if target_path.parent != resolved_dir:
        raise ValueError("非法媒体文件名")
    if not target_path.exists() or not target_path.is_file():
        raise FileNotFoundError("指定的媒体文件不存在")
    target_path.unlink()


async def delete_uploaded_media(
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    filename: str,
) -> Dict[str, Any]:
    """
    安全删除本地上传目录中的指定媒体文件（拦截路径穿越字符）
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)

    if (
        not filename
        or "/" in filename
        or "\\" in filename
        or ".." in filename
        or Path(filename).name != filename
        or not _SAFE_MEDIA_FILENAME_RE.match(filename)
    ):
        raise ValueError("非法媒体文件名")

    await asyncio.to_thread(_delete_media_file_sync, settings.resolved_media_dir, filename)
    logger.info("Uploaded local media deleted: filename=%s", filename)
    return {"deleted": True, "filename": filename}
