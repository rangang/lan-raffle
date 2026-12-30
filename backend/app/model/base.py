from pathlib import Path
from typing import Any

from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """SQLAlchemy ORM 声明式基类"""


def create_wal_async_engine(db_path: Path) -> AsyncEngine:
    """
    创建开启 WAL 高并发读写模式的 SQLite 异步引擎，防止读写阻塞与意外断电损坏
    """
    db_path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_path}",
        connect_args={"timeout": 15},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_connection: Any, _connection_record: Any) -> None:
        # NOTE: 每次建立底层连接时开启 WAL 与外键约束，兼顾高并发读取性能与数据引用完整性
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA synchronous=NORMAL;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.execute("PRAGMA busy_timeout=5000;")
        cursor.close()

    return engine


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    """
    创建异步数据库会话工厂
    """
    return async_sessionmaker(engine, expire_on_commit=False)


async def ensure_sqlite_schema_migrations(engine: AsyncEngine) -> None:
    """
    无损检测并补充历史本地 SQLite 数据库缺失的新增列，防止版本升级后旧库启动报错
    """
    async with engine.begin() as conn:
        session_cols_res = await conn.execute(text("PRAGMA table_info(event_sessions)"))
        session_cols = {row[1] for row in session_cols_res.fetchall()}
        if "custom_config_json" not in session_cols:
            await conn.execute(
                text(
                    "ALTER TABLE event_sessions "
                    "ADD COLUMN custom_config_json TEXT NOT NULL DEFAULT '{}'"
                )
            )

        prize_cols_res = await conn.execute(text("PRAGMA table_info(prize_tiers)"))
        prize_cols = {row[1] for row in prize_cols_res.fetchall()}
        if "image_url" not in prize_cols:
            await conn.execute(
                text("ALTER TABLE prize_tiers ADD COLUMN image_url VARCHAR(255)")
            )

        participant_cols_res = await conn.execute(text("PRAGMA table_info(participants)"))
        participant_cols = {row[1] for row in participant_cols_res.fetchall()}
        if "avatar_url" not in participant_cols:
            await conn.execute(
                text("ALTER TABLE participants ADD COLUMN avatar_url VARCHAR(255)")
            )
