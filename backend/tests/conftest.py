from pathlib import Path
from typing import AsyncGenerator
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.model.base import Base, create_session_factory, create_wal_async_engine
import app.model.entities  # noqa: F401


@pytest.fixture
def test_settings(tmp_path: Path) -> AppSettings:
    """提供隔离临时目录的测试配置"""
    return AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "test_raffle.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="test-host-secret-token-2026",
    )


@pytest.fixture
async def db_session(test_settings: AppSettings) -> AsyncGenerator[AsyncSession, None]:
    """提供初始化好表结构的 SQLite WAL 异步数据库会话"""
    engine = create_wal_async_engine(test_settings.db_path)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = create_session_factory(engine)
    async with factory() as session:
        yield session
    await engine.dispose()
