import asyncio
from contextlib import asynccontextmanager, suppress
from typing import AsyncGenerator, Awaitable, Callable, Dict, Optional

from fastapi import FastAPI, Request, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from app.api import admin_router, participant_router, stage_router, ws_gateway
from app.core.config import AppSettings, get_settings
from app.core.logger import get_logger
from app.core.rate_limiter import SlidingWindowRateLimiter
from app.core.sensitive_filter import set_custom_blocked_words
from app.core.system_tuning import ensure_high_file_descriptor_limit
from app.model.base import (
    Base,
    create_session_factory,
    create_wal_async_engine,
    ensure_sqlite_schema_migrations,
)
import app.model.entities  # noqa: F401
from app.schema.session_schema import StageControlState
from app.service import session_service
from app.service.broadcast_hub import AsymmetricBroadcastHub
from app.service.game_engine_service import InMemoryGameEngine

logger = get_logger(__name__)


async def _broadcast_mobile_frame_nonblocking(
    hub: AsymmetricBroadcastHub,
    frame: Dict[str, object],
) -> None:
    """在独立后台任务中向手机端广播极简同步帧，避免慢连接拖慢大屏 15Hz 主循环"""
    try:
        await hub.broadcast_compact_to_participants(frame)
    except asyncio.CancelledError:
        raise
    except Exception:
        logger.exception("Non-blocking mobile compact broadcast failed")


async def _asymmetric_tick_loop(
    hub: AsymmetricBroadcastHub,
    engine: InMemoryGameEngine,
) -> None:
    """
    后台非对称节流广播协程：
    - 每 66ms (约 15Hz) 向大屏同步活跃游戏舞台帧
    - 每 15 个 tick (约 1Hz) 以非阻塞后台任务向全量在线手机同步极简进度帧，且上一帧未完成时不堆积新任务
    """
    tick_counter = 0
    mobile_broadcast_task: Optional[asyncio.Task[None]] = None
    try:
        while True:
            try:
                await asyncio.sleep(0.066)
                tick_counter += 1
                if engine.active_game != "idle":
                    await hub.broadcast_to_stage(
                        {"type": "game_state", "state": engine.build_stage_state().model_dump()}
                    )
                    if tick_counter % 15 == 0 and (
                        mobile_broadcast_task is None or mobile_broadcast_task.done()
                    ):
                        mobile_broadcast_task = asyncio.create_task(
                            _broadcast_mobile_frame_nonblocking(
                                hub, engine.build_compact_mobile_frame()
                            )
                        )
            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("Asymmetric tick loop frame failed")
    finally:
        if mobile_broadcast_task is not None and not mobile_broadcast_task.done():
            mobile_broadcast_task.cancel()
            with suppress(asyncio.CancelledError):
                await mobile_broadcast_task


def create_app(custom_settings: Optional[AppSettings] = None) -> FastAPI:
    """创建并装配 FastAPI 局域网权威服务端实例"""
    settings = custom_settings or get_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncGenerator[None, None]:
        ensure_high_file_descriptor_limit(65535)
        db_engine = create_wal_async_engine(settings.db_path)
        async with db_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        await ensure_sqlite_schema_migrations(db_engine)

        session_factory = create_session_factory(db_engine)
        async with session_factory() as init_db:
            active_session = await session_service.get_active_session_response(init_db)
            set_custom_blocked_words(active_session.custom_config.custom_blocked_words)

        app_instance.state.settings = settings
        app_instance.state.db_engine = db_engine
        app_instance.state.session_factory = session_factory
        app_instance.state.broadcast_hub = AsymmetricBroadcastHub()
        app_instance.state.game_engine = InMemoryGameEngine()
        app_instance.state.stage_control = StageControlState()
        app_instance.state.apply_rate_limiter = SlidingWindowRateLimiter(
            max_requests=5,
            window_seconds=60.0,
        )
        app_instance.state.avatar_upload_rate_limiter = SlidingWindowRateLimiter(
            max_requests=10,
            window_seconds=60.0,
        )
        app_instance.state.ws_barrage_limiter = SlidingWindowRateLimiter(
            max_requests=1,
            window_seconds=1.0,
        )
        app_instance.state.ws_batch_limiter = SlidingWindowRateLimiter(
            max_requests=10,
            window_seconds=1.0,
        )

        tick_task = asyncio.create_task(
            _asymmetric_tick_loop(
                app_instance.state.broadcast_hub,
                app_instance.state.game_engine,
            )
        )
        logger.info("LAN Raffle FastAPI sidecar listening on %s:%d", settings.host, settings.port)
        try:
            yield
        finally:
            tick_task.cancel()
            with suppress(asyncio.CancelledError):
                await tick_task
            await db_engine.dispose()

    app = FastAPI(title="LAN Raffle Interactive Engine", version="1.0.0", lifespan=lifespan)
    # NOTE: 内置 GZip 压缩使手机端离线 H5 首屏传输低于 120KB，千人同时扫码 1 秒内传完
    app.add_middleware(GZipMiddleware, minimum_size=500)

    @app.middleware("http")
    async def add_media_security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        """为本地上传的 /media/ 静态资源统一注入 nosniff 安全响应头，防止 MIME 嗅探攻击"""
        response = await call_next(request)
        if request.url.path.startswith("/media/"):
            response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.get("/api/v1/health")
    async def health_check() -> Dict[str, str]:
        """轻量级健康探测接口，供桌面端边车就绪探活使用，避免触发数据库查询"""
        return {"status": "ok"}

    app.include_router(admin_router.router)
    app.include_router(stage_router.router)
    app.include_router(participant_router.router)
    app.include_router(ws_gateway.router)

    # NOTE: 必须在前端静态根路径 "/" 之前挂载 /media，避免被前端静态路由吞没
    media_dir = settings.resolved_media_dir
    media_dir.mkdir(parents=True, exist_ok=True)
    app.mount(
        "/media",
        StaticFiles(directory=str(media_dir)),
        name="uploaded_media",
    )

    if settings.frontend_dist_dir.exists():
        app.mount(
            "/",
            StaticFiles(directory=str(settings.frontend_dist_dir), html=True),
            name="offline_h5",
        )

    return app


app = create_app()

if __name__ == "__main__":
    cfg = get_settings()
    # NOTE: 直接传入 app 实例而非字符串路径，避免 PyInstaller 冻结打包后发生二次导入异常
    uvicorn.run(app, host=cfg.host, port=cfg.port, workers=1, log_level="info")
