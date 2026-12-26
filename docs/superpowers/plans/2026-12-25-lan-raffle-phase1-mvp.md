# 局域网桌面互动抽奖与现场游戏系统（第一阶段：千人级核心底座与 MVP）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一款零云端依赖、支持 500~1,000 人局域网离线扫码入池、具备多模式名单审核、3D 星球/大转盘真随机抽奖、断电快照秒级恢复及首批三大王牌互动游戏（一站到底淘汰赛、红蓝阵营大拔河、星光弹幕墙与福袋雨）的 Tauri v2 + Python FastAPI 双屏原生桌面应用。

**Architecture:** 采用方案 A（Tauri v2 原生双屏容器 + Python 3.12+ FastAPI 独立边车服务 + React/TypeScript 三端视图 + SQLite WAL 模式）。后端严格遵循 `api -> service -> repository -> schema -> model` 五层架构，内置 OS 文件句柄提权、本机回环 + `HttpOnly Cookie` 越权隔离、`/22` 子网掩码体检及大屏 `15Hz` / 手机 `1Hz` 非对称广播抑制协议；前端按路由懒加载与 `manualChunks` 严格隔离 Three.js，确保手机端离线 H5 首屏 Gzip 体积 `< 120KB`。

**Tech Stack:** Python 3.12+ (FastAPI, Uvicorn, SQLAlchemy 2.0 Async, aiosqlite, Pydantic v2, psutil, openpyxl, pytest), React 19 + TypeScript + Vite 6 (Three.js, qrcode, Vitest), Tauri v2 (Rust).

---

## 分阶段子计划边界说明（Scope Overview）

根据设计规格文档 `docs/superpowers/specs/2026-12-25-lan-raffle-design.md` 第七节研发演进路线，整体系统拆分为三个独立可交付、可独立测试验收的子计划：

1. **子计划 1（本文件 — 第一阶段 MVP 核心闭环）**：完成千人级高并发底座、局域网 `/22` 网卡体检、Excel 导入与扫码审核双池、防锁屏误踢会话、3D 星球（240 虚拟槽位稳 60FPS）/大转盘抽奖、缺席作废补抽、基础 6 位防伪核销码、断电 JSON 快照恢复、首批三大王牌游戏（一站到底、红蓝拔河、弹幕福袋雨）及 Tauri v2 双屏投放容器。
2. **子计划 2（第二阶段 — 进阶游戏矩阵与门店深度防刷）**：在 Phase 1 状态机基础上扩展“疯狂数钞票晋级赛”、“心有灵犀多数派默契挑战 & 节目打分器”、“马赛克像素揭秘猜图/猜歌王”及门店多波次防刷策略。
3. **子计划 3（第三阶段 — 场景皮肤包、分轨舞台音效、千人协程压测器与一键打包）**：新增年会/校园/门店三套视觉主题包、离线分轨音效控台、内置 1,000 虚拟观众协程压测自检器、全景复盘报表导出及 PyInstaller + Tauri Sidecar 跨平台安装包流水线。

---

## 全局文件职责映射（File Structure Map）

```text
choujiang/
├── .gitignore                                       # Git 忽略规则（虚拟环境、构建产物、运行期 SQLite 与快照）
├── backend/
│   ├── requirements.txt                             # Python 依赖清单（全兼容 Python 3.12~3.14）
│   ├── pytest.ini                                   # pytest 异步测试配置
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                                  # FastAPI 入口、生命周期、Gzip 离线静态托管
│   │   ├── core/
│   │   │   ├── __init__.py
│   │   │   ├── config.py                            # 环境变量与路径配置（密钥从环境变量读取）
│   │   │   ├── logger.py                            # 标准 logging 模块初始化（禁 print，防敏感日志）
│   │   │   ├── system_tuning.py                     # RLIMIT_NOFILE 句柄提权与 Windows 事件循环适配
│   │   │   └── sensitive_filter.py                  # 离线敏感词过滤、XSS 控制字符清洗、标识脱敏工具
│   │   ├── model/                                   # 第 5 层：ORM 模型定义
│   │   │   ├── __init__.py
│   │   │   ├── base.py                              # SQLite AsyncEngine（强制开启 WAL 模式）与 DeclarativeBase
│   │   │   └── entities.py                          # EventSession, Participant, PrizeTier, WinRecord, GameRound
│   │   ├── schema/                                  # 第 4 层：Pydantic v2 请求校验与响应脱敏模型
│   │   │   ├── __init__.py
│   │   │   ├── session_schema.py                    # 活动场次与网卡体检报告 Schema
│   │   │   ├── participant_schema.py                # 扫码入池申请、审核与脱敏参与者 Schema
│   │   │   ├── raffle_schema.py                     # 奖项创建、开奖请求、缺席补抽与核销码 Schema
│   │   │   └── game_schema.py                       # 三大 MVP 游戏导播指令与玩家上行动作 Schema
│   │   ├── repository/                              # 第 3 层：数据库访问与本地快照持久化
│   │   │   ├── __init__.py
│   │   │   ├── session_repo.py                      # 场次配置读写
│   │   │   ├── participant_repo.py                  # 参与者持久化、令牌查询、批量审核更新
│   │   │   ├── raffle_repo.py                       # 奖项查询、中奖记录写入、缺席作废与核销事务
│   │   │   ├── game_repo.py                         # 游戏回合结束单次批量落盘
│   │   │   └── snapshot_repo.py                     # 增量时间戳 JSON 快照生成与断电秒级恢复
│   │   ├── service/                                 # 第 2 层：业务逻辑与权限校验（严守 service 层鉴权）
│   │   │   ├── __init__.py
│   │   │   ├── auth_service.py                      # 本机回环 IP + HOST_ADMIN_TOKEN 鉴权 & 参与者令牌校验
│   │   │   ├── network_service.py                   # 多网卡枚举、虚拟网卡过滤、有线/无线识别、/22 掩码预警
│   │   │   ├── roster_service.py                    # Excel/CSV 导入、三模式入池、红蓝均衡分阵营、防锁屏误踢
│   │   │   ├── raffle_service.py                    # SystemRandom + Fisher-Yates 抽取、分组排他、补抽、核销码
│   │   │   ├── broadcast_hub.py                     # 非对称广播中心（大屏 15Hz vs 手机 1Hz 预序列化字节流）
│   │   │   └── game_engine_service.py               # 内存高频状态机（一站到底、红蓝拔河、弹幕墙与福袋雨）
│   │   └── api/                                     # 第 1 层：HTTP/WebSocket 网关（严禁直接操作数据库）
│   │       ├── __init__.py
│   │       ├── dependencies.py                      # 数据库 AsyncSession 注入与客户端信息提取
│   │       ├── admin_router.py                      # /api/v1/admin/* 主控端管理接口
│   │       ├── stage_router.py                      # /api/v1/stage/* 大屏投影初始态只读接口
│   │       ├── participant_router.py                # /api/v1/participant/* 局域网手机端白名单接口
│   │       └── ws_gateway.py                        # /ws/admin, /ws/stage, /ws/participant 多频道实时网关
│   └── tests/
│       ├── conftest.py                              # 隔离临时 SQLite WAL 数据库与配置 Fixture
│       ├── test_system_and_network.py               # 句柄提权、脱敏过滤与 /22 子网掩码预警测试
│       ├── test_auth_and_roster.py                  # 越权拦截、三种入池工作流、Excel 导入与快照恢复测试
│       ├── test_raffle_service.py                   # 密码学随机抽取、防重、权重翻倍、缺席补抽与核销测试
│       └── test_game_and_ws.py                      # 三大游戏内存削峰、非对称广播与 API/WS 端到端测试
├── frontend/
│   ├── package.json                                 # 前端依赖与脚本
│   ├── tsconfig.json                                # TypeScript 严格模式配置
│   ├── vite.config.ts                               # Three.js 独立分包配置（保障手机端首屏 Gzip < 120KB）
│   ├── index.html                                   # 纯离线零外部 CDN 页面模板
│   └── src/
│       ├── main.tsx                                 # React.lazy 按路径懒加载分发 (/console, /stage, /m)
│       ├── styles/
│       │   └── global.css                           # 离线视觉变量与通用响应式样式
│       ├── types/
│       │   └── domain.ts                            # 前后端对齐的领域类型定义
│       ├── services/
│       │   └── api-client.ts                        # 带 credentials: 'include' 的 REST 请求封装
│       ├── hooks/
│       │   ├── use-lan-web-socket.ts                # 500~2500ms 随机抖动退避重连与心跳 Hook
│       │   ├── use-game-throttle-render.ts          # requestAnimationFrame 合并高频推送防掉帧 Hook
│       │   ├── use-raffle-controller.ts             # 抽奖滚动、定格开奖与补抽状态管理 Hook
│       │   ├── use-participant-session.ts           # 手机端静默会话恢复、入池与手柄状态 Hook
│       │   └── use-dual-screen.ts                   # Tauri v2 副屏枚举与无边框全屏投放 Hook
│       ├── pages/
│       │   ├── console-page/
│       │   │   ├── index.tsx                        # 导播控制台主容器
│       │   │   ├── network-health-banner.tsx        # 多网卡 IP 切换与 /22 子网掩码预警条
│       │   │   ├── roster-manager-panel.tsx         # Excel 导入、入池开关与定高虚拟滚动名单/审核列表
│       │   │   ├── raffle-control-panel.tsx         # 奖项管理、开奖控制、缺席补抽、核销验证与快照恢复
│       │   │   └── game-director-panel.tsx          # 三大互动游戏导播切场与定格弹幕抽锦鲤面板
│       │   ├── stage-page/
│       │   │   ├── index.tsx                        # 大屏投影主容器
│       │   │   ├── qr-join-overlay.tsx              # 本地 SVG 二维码与无外网 Wi-Fi 保持连接引导浮层
│       │   │   ├── sphere-3d-canvas.tsx             # Three.js 240 虚拟槽位星球抽奖渲染组件
│       │   │   ├── lucky-wheel-canvas.tsx           # 2D Canvas 幸运大转盘抽奖组件
│       │   │   └── stage-game-arena.tsx             # 大屏三大游戏实时竞技舞台与飘屏弹幕层
│       │   └── mobile-page/
│       │       ├── index.tsx                        # 手机端轻量主容器（零 Three.js 引用）
│       │       ├── join-apply-form.tsx              # 主动申请入池表单与待审核提示组件
│       │       ├── win-ticket-modal.tsx             # 中奖通知与动态呼吸 6 位核销码弹窗
│       │       └── mobile-game-pad.tsx              # 双模无陀螺仪游戏手柄（含 200ms 本地聚合上报）
│       └── test/
│           └── bundle-and-hooks.test.ts             # 随机抖动算法测试与手机端代码包零 Three.js 断言
└── src-tauri/
    ├── Cargo.toml                                   # Tauri v2 Rust 依赖清单
    ├── build.rs                                     # Tauri 构建钩子
    ├── tauri.conf.json                              # 窗口参数与离线安全 CSP 配置
    ├── capabilities/
    │   └── default.json                             # 多窗口管理与显示器枚举权限声明
    └── src/
        ├── main.rs                                  # 桌面二进制入口
        └── lib.rs                                   # 生成随机 HOST_ADMIN_TOKEN、守护 FastAPI 子进程、双屏窗口指令
```

---

### Task 1: 初始化 Git 仓库与 Python 后端基础工程

**Files:**
- Create: `.gitignore`
- Create: `backend/requirements.txt`
- Create: `backend/pytest.ini`
- Create: `backend/app/__init__.py`
- Create: `backend/app/core/__init__.py`
- Create: `backend/app/core/config.py`
- Create: `backend/app/core/logger.py`

- [ ] **Step 1: 初始化 Git 仓库并创建 `.gitignore`**

Run: `git init`

创建 `.gitignore`：

```gitignore
# Python
.venv/
__pycache__/
*.py[cod]
.pytest_cache/
backend/data/

# Frontend
node_modules/
frontend/dist/

# Tauri / Rust
src-tauri/target/

# OS
.DS_Store
```

- [ ] **Step 2: 创建 `backend/requirements.txt` 与 `backend/pytest.ini`**

`backend/requirements.txt`:

```text
fastapi>=0.115.0
uvicorn>=0.34.0
websockets>=14.0
sqlalchemy>=2.0.38
aiosqlite>=0.20.0
pydantic>=2.10.0
python-multipart>=0.0.20
openpyxl>=3.1.5
psutil>=7.0.0
pytest>=8.3.0
pytest-asyncio>=0.25.0
httpx>=0.28.0
```

`backend/pytest.ini`:

```ini
[pytest]
asyncio_mode = auto
pythonpath = .
testpaths = tests
```

- [ ] **Step 3: 创建虚拟环境并安装依赖**

Run:
```bash
python3 -m venv .venv && ./.venv/bin/pip install -r backend/requirements.txt
```
Expected: 所有依赖成功安装且退出码为 0。

- [ ] **Step 4: 实现环境变量配置与统一日志模块**

创建空文件 `backend/app/__init__.py` 与 `backend/app/core/__init__.py`，随后创建 `backend/app/core/config.py`：

```python
import os
import secrets
from dataclasses import dataclass
from pathlib import Path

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
    )
```

创建 `backend/app/core/logger.py`：

```python
import logging
import sys


def get_logger(name: str) -> logging.Logger:
    """
    获取统一格式的标准日志记录器，禁止使用 print 输出运行日志
    """
    logger = logging.getLogger(name)
    if not logging.getLogger().handlers:
        handler = logging.StreamHandler(sys.stdout)
        formatter = logging.Formatter(
            "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
        )
        handler.setFormatter(formatter)
        root_logger = logging.getLogger()
        root_logger.setLevel(logging.INFO)
        root_logger.addHandler(handler)
    return logger
```

- [ ] **Step 5: 提交基础工程骨架**

```bash
git add .gitignore backend/requirements.txt backend/pytest.ini backend/app/__init__.py backend/app/core/
git commit -m "chore: initialize backend project skeleton with config and logging"
```

---

### Task 2: 实现千人句柄提权、离线敏感词过滤与局域网 `/22` 网卡体检服务

**Files:**
- Create: `backend/app/core/system_tuning.py`
- Create: `backend/app/core/sensitive_filter.py`
- Create: `backend/app/schema/__init__.py`
- Create: `backend/app/schema/session_schema.py`
- Create: `backend/app/service/__init__.py`
- Create: `backend/app/service/network_service.py`
- Test: `backend/tests/test_system_and_network.py`

- [ ] **Step 1: 编写句柄提权、敏感词脱敏与 `/22` 子网掩码预警的失败测试**

创建 `backend/tests/test_system_and_network.py`：

```python
import pytest

from app.core.sensitive_filter import contains_sensitive_word, mask_identifier, sanitize_plain_text
from app.core.system_tuning import ensure_high_file_descriptor_limit
from app.service.network_service import calculate_usable_hosts, evaluate_lan_health
from app.schema.session_schema import NetworkInterfaceInfo


def test_ensure_high_file_descriptor_limit_returns_positive_limit() -> None:
    soft_limit, hard_limit = ensure_high_file_descriptor_limit(target_soft_limit=8192)
    assert soft_limit >= 256
    assert hard_limit >= soft_limit


def test_sensitive_filter_and_identifier_masking() -> None:
    assert contains_sensitive_word("我是管理员赌博测试") is True
    assert contains_sensitive_word("技术部张伟") is False
    assert sanitize_plain_text("  <b>王小明</b>\x00  ") == "王小明"
    assert mask_identifier("13812345678") == "138****5678"
    assert mask_identifier("EMP9527") == "EM***27"


def test_subnet_capacity_and_500_people_warning() -> None:
    assert calculate_usable_hosts("255.255.255.0") == 254
    assert calculate_usable_hosts("255.255.252.0") == 1022

    wifi_24_iface = NetworkInterfaceInfo(
        name="en0",
        ip="192.168.1.100",
        netmask="255.255.255.0",
        cidr_prefix=24,
        usable_hosts=254,
        is_wireless=True,
    )
    warnings = evaluate_lan_health(selected=wifi_24_iface, expected_capacity=800)
    assert any("/22" in item for item in warnings)
    assert any("千兆网线" in item for item in warnings)

    wired_22_iface = NetworkInterfaceInfo(
        name="en5",
        ip="192.168.0.10",
        netmask="255.255.252.0",
        cidr_prefix=22,
        usable_hosts=1022,
        is_wireless=False,
    )
    assert evaluate_lan_health(selected=wired_22_iface, expected_capacity=800) == []
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/pytest tests/test_system_and_network.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app.core.sensitive_filter'`)

- [ ] **Step 3: 实现 `system_tuning.py`、`sensitive_filter.py`、`session_schema.py` 与 `network_service.py`**

创建 `backend/app/core/system_tuning.py`：

```python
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
```

创建 `backend/app/core/sensitive_filter.py`：

```python
import re

# NOTE: 内置基础离线敏感与恶搞拦截词表，避免无外网环境下依赖云端内容审核接口
_BLOCKED_KEYWORDS: tuple[str, ...] = (
    "赌博",
    "博彩",
    "色情",
    "毒品",
    "代开发票",
    "诈骗",
    "傻逼",
    "操你",
    "fuck",
    "shit",
)

_HTML_TAG_PATTERN = re.compile(r"<[^>]+>")
_CONTROL_CHAR_PATTERN = re.compile(r"[\x00-\x1f\x7f]")


def sanitize_plain_text(raw: str) -> str:
    """
    剥离 HTML 标签与不可见控制字符，从源头配合前端文本节点渲染阻断 XSS 注入
    """
    without_tags = _HTML_TAG_PATTERN.sub("", raw)
    without_ctrl = _CONTROL_CHAR_PATTERN.sub("", without_tags)
    return without_ctrl.strip()


def contains_sensitive_word(text: str) -> bool:
    """
    检测昵称或弹幕是否包含违禁敏感词
    """
    normalized = text.lower().replace(" ", "")
    return any(word in normalized for word in _BLOCKED_KEYWORDS)


def mask_identifier(identifier: str) -> str:
    """
    对手机号、工号或小票号进行公开展示脱敏，防止大屏泄露个人敏感信息
    """
    cleaned = identifier.strip()
    length = len(cleaned)
    if length == 0:
        return ""
    if length == 11 and cleaned.isdigit():
        return f"{cleaned[:3]}****{cleaned[-4:]}"
    if length <= 3:
        return f"{cleaned[0]}**"
    if length <= 6:
        return f"{cleaned[:1]}***{cleaned[-1:]}"
    return f"{cleaned[:2]}***{cleaned[-2:]}"
```

创建空文件 `backend/app/schema/__init__.py` 并创建 `backend/app/schema/session_schema.py`：

```python
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

ScenePresetType = Literal["annual_party", "campus_event", "store_promo"]
JoinModeType = Literal["open", "whitelist_or_apply", "manual_review"]


class NetworkInterfaceInfo(BaseModel):
    """本机局域网网卡信息"""

    name: str
    ip: str
    netmask: str
    cidr_prefix: int
    usable_hosts: int
    is_wireless: bool


class NetworkHealthReport(BaseModel):
    """千人级会场局域网组网体检报告"""

    interfaces: List[NetworkInterfaceInfo]
    selected_ip: str
    join_url: str
    warnings: List[str]


class SessionUpdateRequest(BaseModel):
    """导播控制台更新活动场次配置请求"""

    title: str = Field(min_length=1, max_length=60)
    scene_preset: ScenePresetType = "annual_party"
    join_mode: JoinModeType = "open"
    entry_pin: Optional[str] = Field(default=None, pattern=r"^\d{4}$")
    expected_capacity: int = Field(default=200, ge=10, le=5000)
    allow_join: bool = True
    preferred_ip: Optional[str] = None


class SessionResponse(BaseModel):
    """活动场次配置响应"""

    id: int
    title: str
    scene_preset: ScenePresetType
    join_mode: JoinModeType
    has_entry_pin: bool
    entry_pin_preview: Optional[str] = None
    expected_capacity: int
    allow_join: bool
    preferred_ip: Optional[str] = None
```

创建空文件 `backend/app/service/__init__.py` 并创建 `backend/app/service/network_service.py`：

```python
import ipaddress
import socket
from typing import List, Optional

import psutil

from app.schema.session_schema import NetworkHealthReport, NetworkInterfaceInfo

# NOTE: 过滤容器、VPN 隧道及虚拟机桥接网卡，避免大屏二维码生成手机无法访问的本机虚拟网段
_IGNORED_IFACE_PREFIXES: tuple[str, ...] = (
    "lo",
    "utun",
    "tun",
    "tap",
    "docker",
    "br-",
    "veth",
    "vmnet",
    "vboxnet",
    "awdl",
    "llw",
    "bridge",
)

_WIRELESS_HINTS: tuple[str, ...] = ("wlan", "wi-fi", "wifi", "airport")


def calculate_usable_hosts(netmask: str) -> int:
    """
    根据 IPv4 子网掩码计算可用主机 IP 容量
    """
    network = ipaddress.IPv4Network(f"0.0.0.0/{netmask}", strict=False)
    if network.prefixlen >= 31:
        return 1
    return max(0, network.num_addresses - 2)


def _guess_is_wireless(iface_name: str) -> bool:
    lowered = iface_name.lower()
    if any(hint in lowered for hint in _WIRELESS_HINTS):
        return True
    # NOTE: macOS 默认内置 Wi-Fi 通常为 en0，外接 Type-C 千兆有线网卡通常为 en4/en5+
    return lowered == "en0"


def list_lan_interfaces() -> List[NetworkInterfaceInfo]:
    """
    枚举本机处于激活状态的私有局域网 IPv4 网卡列表（优先排序有线网卡）
    """
    stats_map = psutil.net_if_stats()
    addrs_map = psutil.net_if_addrs()
    results: List[NetworkInterfaceInfo] = []

    for iface_name, addr_list in addrs_map.items():
        lowered = iface_name.lower()
        if lowered.startswith(_IGNORED_IFACE_PREFIXES):
            continue
        iface_stat = stats_map.get(iface_name)
        if iface_stat is not None and not iface_stat.isup:
            continue

        for snic in addr_list:
            if snic.family != socket.AF_INET or not snic.address or not snic.netmask:
                continue
            try:
                ip_obj = ipaddress.IPv4Address(snic.address)
            except ipaddress.AddressValueError:
                continue
            if ip_obj.is_loopback or ip_obj.is_link_local:
                continue
            network = ipaddress.IPv4Network(f"0.0.0.0/{snic.netmask}", strict=False)
            results.append(
                NetworkInterfaceInfo(
                    name=iface_name,
                    ip=snic.address,
                    netmask=snic.netmask,
                    cidr_prefix=network.prefixlen,
                    usable_hosts=calculate_usable_hosts(snic.netmask),
                    is_wireless=_guess_is_wireless(iface_name),
                )
            )

    results.sort(key=lambda item: (item.is_wireless, -item.usable_hosts))
    return results


def evaluate_lan_health(selected: NetworkInterfaceInfo, expected_capacity: int) -> List[str]:
    """
    校验当前所选网卡的子网掩码与物理介质是否满足现场目标人数要求
    """
    warnings: List[str] = []
    if selected.usable_hosts < expected_capacity:
        warnings.append(
            f"当前子网掩码 /{selected.cidr_prefix} ({selected.netmask}) 最多仅可分配 "
            f"{selected.usable_hosts} 个 IP，低于预计人数 {expected_capacity} 人！"
            "500~1000 人大型会场请将路由器 DHCP 子网掩码扩充至 255.255.252.0 (/22)。"
        )
    if expected_capacity >= 300 and selected.is_wireless:
        warnings.append(
            f"检测到主机当前使用无线网卡 ({selected.name}: {selected.ip})。"
            "百人/千人会场强烈建议主办方电脑插千兆网线直连核心交换机，把无线空口留给观众并规避 AP 隔离。"
        )
    return warnings


def build_network_health_report(
    port: int,
    expected_capacity: int,
    preferred_ip: Optional[str] = None,
) -> NetworkHealthReport:
    """
    生成供导播控制台和大屏二维码使用的局域网连接体检报告
    """
    interfaces = list_lan_interfaces()
    if not interfaces:
        fallback = NetworkInterfaceInfo(
            name="loopback",
            ip="127.0.0.1",
            netmask="255.0.0.0",
            cidr_prefix=8,
            usable_hosts=1,
            is_wireless=False,
        )
        return NetworkHealthReport(
            interfaces=[fallback],
            selected_ip="127.0.0.1",
            join_url=f"http://127.0.0.1:{port}/#/m",
            warnings=["未检测到活动的局域网连接，请连接现场路由器或交换机。"],
        )

    selected = next((item for item in interfaces if item.ip == preferred_ip), interfaces[0])
    warnings = evaluate_lan_health(selected=selected, expected_capacity=expected_capacity)
    return NetworkHealthReport(
        interfaces=interfaces,
        selected_ip=selected.ip,
        join_url=f"http://{selected.ip}:{port}/#/m",
        warnings=warnings,
    )
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/pytest tests/test_system_and_network.py -v`
Expected: PASS (3 passed)

- [ ] **Step 5: 提交句柄提权、脱敏过滤与网卡体检模块**

```bash
git add backend/app/core/system_tuning.py backend/app/core/sensitive_filter.py backend/app/schema/ backend/app/service/ backend/tests/test_system_and_network.py
git commit -m "feat: add fd limit tuning, sensitive filter, and /22 subnet health checker"
```

---

### Task 3: 建立 SQLite WAL 模式 ORM 模型、Pydantic 业务 Schema 与断电快照仓储层

**Files:**
- Create: `backend/app/model/__init__.py`
- Create: `backend/app/model/base.py`
- Create: `backend/app/model/entities.py`
- Create: `backend/app/schema/participant_schema.py`
- Create: `backend/app/schema/raffle_schema.py`
- Create: `backend/app/schema/game_schema.py`
- Create: `backend/app/repository/__init__.py`
- Create: `backend/app/repository/session_repo.py`
- Create: `backend/app/repository/participant_repo.py`
- Create: `backend/app/repository/raffle_repo.py`
- Create: `backend/app/repository/game_repo.py`
- Create: `backend/app/repository/snapshot_repo.py`
- Create: `backend/tests/conftest.py`

- [ ] **Step 1: 创建 SQLite WAL 异步引擎与五大核心 ORM 模型**

创建空文件 `backend/app/model/__init__.py`，随后创建 `backend/app/model/base.py`：

```python
from pathlib import Path
from typing import Any

from sqlalchemy import event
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
```

创建 `backend/app/model/entities.py`：

```python
from datetime import datetime, timezone
from typing import Optional

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.model.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class EventSession(Base):
    """活动场次配置表"""

    __tablename__ = "event_sessions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    title: Mapped[str] = mapped_column(String(80), default="2026 盛典互动抽奖现场")
    scene_preset: Mapped[str] = mapped_column(String(32), default="annual_party")
    join_mode: Mapped[str] = mapped_column(String(32), default="open")
    entry_pin: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    expected_capacity: Mapped[int] = mapped_column(Integer, default=200)
    allow_join: Mapped[bool] = mapped_column(Boolean, default=True)
    preferred_ip: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class Participant(Base):
    """持久化参与者名单池（严格解耦抽奖资格与实时 WebSocket 在线态）"""

    __tablename__ = "participants"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    lucky_number: Mapped[str] = mapped_column(String(24), index=True)
    display_name: Mapped[str] = mapped_column(String(64))
    group_name: Mapped[str] = mapped_column(String(64), default="默认分组")
    identifier_code: Mapped[str] = mapped_column(String(64), default="")
    camp: Mapped[str] = mapped_column(String(16), default="red")
    source: Mapped[str] = mapped_column(String(24), default="applied")
    review_status: Mapped[str] = mapped_column(String(24), default="approved", index=True)
    session_token: Mapped[Optional[str]] = mapped_column(String(96), unique=True, nullable=True, index=True)
    weight_bonus: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)


class PrizeTier(Base):
    """奖项阶梯配置表"""

    __tablename__ = "prize_tiers"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    name: Mapped[str] = mapped_column(String(64))
    reward_desc: Mapped[str] = mapped_column(String(120), default="")
    total_quota: Mapped[int] = mapped_column(Integer, default=1)
    batch_size: Mapped[int] = mapped_column(Integer, default=1)
    allow_repeat_win: Mapped[bool] = mapped_column(Boolean, default=False)
    target_group: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    visual_theme: Mapped[str] = mapped_column(String(32), default="sphere_3d")
    sort_order: Mapped[int] = mapped_column(Integer, default=1)


class WinRecord(Base):
    """中奖与门店核销记录表"""

    __tablename__ = "win_records"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    prize_tier_id: Mapped[int] = mapped_column(ForeignKey("prize_tiers.id"), index=True)
    participant_id: Mapped[int] = mapped_column(ForeignKey("participants.id"), index=True)
    status: Mapped[str] = mapped_column(String(24), default="valid", index=True)
    redemption_code: Mapped[str] = mapped_column(String(16), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
    redeemed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)


class GameRound(Base):
    """互动游戏回合归档表（游戏进行期纯内存累加，结束瞬间单次写入）"""

    __tablename__ = "game_rounds"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[int] = mapped_column(ForeignKey("event_sessions.id"), index=True)
    game_type: Mapped[str] = mapped_column(String(32))
    status: Mapped[str] = mapped_column(String(24), default="finished")
    summary_json: Mapped[str] = mapped_column(Text, default="{}")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utc_now)
```

- [ ] **Step 2: 创建参与者、抽奖与游戏的 Pydantic v2 Schema**

创建 `backend/app/schema/participant_schema.py`：

```python
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

CampType = Literal["red", "blue"]
ReviewStatusType = Literal["pre_imported", "pending", "approved", "rejected"]


class ParticipantApplyRequest(BaseModel):
    """手机端主动扫码申请入池请求"""

    display_name: str = Field(min_length=1, max_length=32)
    group_name: str = Field(default="默认分组", max_length=32)
    identifier_code: str = Field(default="", max_length=32)
    entry_pin: Optional[str] = Field(default=None, max_length=8)


class RosterReviewRequest(BaseModel):
    """控制台批量审核入池申请请求"""

    participant_ids: List[int] = Field(min_length=1)
    approve: bool


class ParticipantPublicView(BaseModel):
    """大屏与公开广播脱敏后的参与者视图"""

    id: int
    lucky_number: str
    display_name: str
    group_name: str
    masked_identifier: str
    camp: CampType
    review_status: ReviewStatusType
    weight_bonus: int
    is_online: bool = False


class ParticipantAdminView(ParticipantPublicView):
    """控制台完整参与者管理视图"""

    raw_identifier: str
    source: str


class ParticipantSelfTicket(BaseModel):
    """参与者手机端看到的个人中奖凭证（含 6 位动态核销码）"""

    win_record_id: int
    prize_name: str
    reward_desc: str
    status: str
    redemption_code: str


class ParticipantMeResponse(BaseModel):
    """手机端静默恢复会话响应"""

    joined: bool
    participant: Optional[ParticipantPublicView] = None
    tickets: List[ParticipantSelfTicket] = []
    session_title: str
    allow_join: bool
    require_pin: bool
```

创建 `backend/app/schema/raffle_schema.py`：

```python
from typing import List, Literal, Optional
from pydantic import BaseModel, Field

VisualThemeType = Literal["sphere_3d", "lucky_wheel"]


class PrizeTierCreateRequest(BaseModel):
    """创建奖项请求"""

    name: str = Field(min_length=1, max_length=40)
    reward_desc: str = Field(default="", max_length=100)
    total_quota: int = Field(ge=1, le=1000)
    batch_size: int = Field(default=1, ge=1, le=100)
    allow_repeat_win: bool = False
    target_group: Optional[str] = Field(default=None, max_length=32)
    visual_theme: VisualThemeType = "sphere_3d"
    sort_order: int = Field(default=1, ge=1, le=100)


class PrizeTierView(BaseModel):
    """奖项状态视图"""

    id: int
    name: str
    reward_desc: str
    total_quota: int
    drawn_count: int
    batch_size: int
    allow_repeat_win: bool
    target_group: Optional[str]
    visual_theme: VisualThemeType
    sort_order: int


class RaffleDrawRequest(BaseModel):
    """执行服务端真随机开奖请求"""

    prize_tier_id: int
    count: Optional[int] = Field(default=None, ge=1, le=100)
    require_currently_online: bool = False
    candidate_participant_ids: Optional[List[int]] = None


class ForfeitRedrawRequest(BaseModel):
    """缺席作废并补抽 1 人请求"""

    win_record_id: int
    require_currently_online: bool = False


class RedeemCodeRequest(BaseModel):
    """门店/领奖台核销 6 位中奖码请求"""

    redemption_code: str = Field(min_length=6, max_length=8)


class WinnerPublicView(BaseModel):
    """大屏脱敏中奖记录视图（不含防伪核销码，防台下观众偷拍代领）"""

    win_record_id: int
    prize_tier_id: int
    prize_name: str
    reward_desc: str
    participant_id: int
    lucky_number: str
    display_name: str
    group_name: str
    masked_identifier: str
    status: str


class WinnerAdminView(WinnerPublicView):
    """控制台完整中奖记录视图（含核销码核对）"""

    redemption_code: str
```

创建 `backend/app/schema/game_schema.py`：

```python
from typing import Dict, List, Literal, Optional
from pydantic import BaseModel, Field

GameType = Literal["idle", "survivor_quiz", "tug_of_war", "barrage_lucky_bag"]


class QuizQuestionPayload(BaseModel):
    """一站到底题目配置"""

    prompt: str = Field(min_length=1, max_length=120)
    options: List[str] = Field(min_length=2, max_length=4)
    correct_index: int = Field(ge=0, le=3)
    time_limit_sec: int = Field(default=8, ge=3, le=30)


class GameDirectorCommand(BaseModel):
    """导播控制台切换或操控互动游戏指令"""

    action: Literal[
        "switch_game",
        "quiz_push_question",
        "quiz_reveal_answer",
        "tug_start",
        "tug_finish",
        "lucky_bag_start",
        "freeze_barrage_draw",
        "reset_to_idle",
    ]
    game_type: Optional[GameType] = None
    question: Optional[QuizQuestionPayload] = None
    duration_sec: int = Field(default=30, ge=5, le=180)
    bag_reward_quota: int = Field(default=20, ge=1, le=500)
    double_winner_camp_weight: bool = True


class LeaderboardEntry(BaseModel):
    """排行榜单项"""

    participant_id: int
    display_name: str
    group_name: str
    score: int


class BarrageItemView(BaseModel):
    """星光弹幕单项"""

    barrage_id: int
    participant_id: int
    display_name: str
    content: str


class StageGameStateView(BaseModel):
    """推送给大屏 15Hz 渲染的游戏完整状态快照"""

    active_game: GameType
    phase: str
    survivor_count: int = 0
    question_prompt: str = ""
    question_options: List[str] = []
    revealed_answer_index: Optional[int] = None
    survivor_ids: List[int] = []
    red_score: int = 0
    blue_score: int = 0
    red_top5: List[LeaderboardEntry] = []
    blue_top5: List[LeaderboardEntry] = []
    recent_barrages: List[BarrageItemView] = []
    frozen_winner: Optional[BarrageItemView] = None
    remaining_lucky_bags: int = 0
    option_counts: Dict[int, int] = {}
```

- [ ] **Step 3: 实现 Repository 数据访问层与增量 JSON 快照模块**

创建空文件 `backend/app/repository/__init__.py`，随后创建 `backend/app/repository/session_repo.py`：

```python
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import EventSession
from app.schema.session_schema import SessionUpdateRequest


async def get_or_create_active_session(db: AsyncSession) -> EventSession:
    """
    获取当前活跃场次；首次启动数据库为空时自动初始化默认场次
    """
    result = await db.execute(select(EventSession).order_by(EventSession.id.asc()).limit(1))
    session_obj = result.scalar_one_or_none()
    if session_obj is None:
        session_obj = EventSession(
            title="2026 盛典局域网互动抽奖",
            scene_preset="annual_party",
            join_mode="open",
            expected_capacity=200,
            allow_join=True,
        )
        db.add(session_obj)
        await db.commit()
        await db.refresh(session_obj)
    return session_obj


async def update_active_session(
    db: AsyncSession,
    session_obj: EventSession,
    payload: SessionUpdateRequest,
) -> EventSession:
    """
    持久化更新场次设置
    """
    session_obj.title = payload.title
    session_obj.scene_preset = payload.scene_preset
    session_obj.join_mode = payload.join_mode
    session_obj.entry_pin = payload.entry_pin
    session_obj.expected_capacity = payload.expected_capacity
    session_obj.allow_join = payload.allow_join
    session_obj.preferred_ip = payload.preferred_ip
    await db.commit()
    await db.refresh(session_obj)
    return session_obj
```

创建 `backend/app/repository/participant_repo.py`：

```python
from typing import List, Optional, Tuple
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import Participant


async def count_camps(db: AsyncSession, session_id: int) -> Tuple[int, int]:
    """
    统计当前场次红蓝阵营人数，用于新入池用户自动均衡分配阵营
    """
    rows = await db.execute(
        select(Participant.camp, func.count(Participant.id))
        .where(Participant.session_id == session_id)
        .group_by(Participant.camp)
    )
    counts = dict(rows.all())
    return int(counts.get("red", 0)), int(counts.get("blue", 0))


async def next_lucky_number(db: AsyncSession, session_id: int) -> str:
    """
    生成递增专属幸运编号（如 NO.0001）
    """
    total_res = await db.execute(
        select(func.count(Participant.id)).where(Participant.session_id == session_id)
    )
    seq = int(total_res.scalar_one() or 0) + 1
    return f"NO.{seq:04d}"


async def find_by_token(db: AsyncSession, token: str) -> Optional[Participant]:
    """
    通过手机端 HttpOnly Cookie 令牌查找持久化参与者身份
    """
    res = await db.execute(select(Participant).where(Participant.session_token == token))
    return res.scalar_one_or_none()


async def find_preset_whitelist_match(
    db: AsyncSession,
    session_id: int,
    display_name: str,
    identifier_code: str,
) -> Optional[Participant]:
    """
    在提前导入的预设白名单中匹配现场扫码签到的员工/学生
    """
    stmt = select(Participant).where(
        Participant.session_id == session_id,
        Participant.source == "preset",
        Participant.display_name == display_name,
    )
    if identifier_code:
        stmt = stmt.where(Participant.identifier_code == identifier_code)
    res = await db.execute(stmt.limit(1))
    return res.scalar_one_or_none()


async def create_participant(db: AsyncSession, entity: Participant) -> Participant:
    """
    插入新参与者记录
    """
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return entity


async def list_participants(
    db: AsyncSession,
    session_id: int,
    status_filter: Optional[str] = None,
) -> List[Participant]:
    """
    按场次查询参与者列表
    """
    stmt = select(Participant).where(Participant.session_id == session_id)
    if status_filter is not None:
        stmt = stmt.where(Participant.review_status == status_filter)
    stmt = stmt.order_by(Participant.id.asc())
    res = await db.execute(stmt)
    return list(res.scalars().all())


async def batch_update_review_status(
    db: AsyncSession,
    session_id: int,
    participant_ids: List[int],
    new_status: str,
) -> int:
    """
    批量更新待审核申请状态（一键通过或驳回）
    """
    res = await db.execute(
        update(Participant)
        .where(Participant.session_id == session_id, Participant.id.in_(participant_ids))
        .values(review_status=new_status)
    )
    await db.commit()
    return int(res.rowcount or 0)


async def boost_camp_weight(db: AsyncSession, session_id: int, winning_camp: str) -> None:
    """
    红蓝拔河获胜阵营全员解锁双倍抽奖权重
    """
    await db.execute(
        update(Participant)
        .where(
            Participant.session_id == session_id,
            Participant.camp == winning_camp,
            Participant.review_status == "approved",
        )
        .values(weight_bonus=2)
    )
    await db.commit()
```

创建 `backend/app/repository/raffle_repo.py`：

```python
from datetime import datetime, timezone
from typing import List, Optional, Set, Tuple
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import Participant, PrizeTier, WinRecord


async def create_prize_tier(db: AsyncSession, prize: PrizeTier) -> PrizeTier:
    """创建奖项"""
    db.add(prize)
    await db.commit()
    await db.refresh(prize)
    return prize


async def get_prize_tier(db: AsyncSession, prize_tier_id: int) -> Optional[PrizeTier]:
    """按 ID 查询奖项"""
    res = await db.execute(select(PrizeTier).where(PrizeTier.id == prize_tier_id))
    return res.scalar_one_or_none()


async def list_prize_tiers(db: AsyncSession, session_id: int) -> List[PrizeTier]:
    """查询场次下全部奖项"""
    res = await db.execute(
        select(PrizeTier)
        .where(PrizeTier.session_id == session_id)
        .order_by(PrizeTier.sort_order.asc(), PrizeTier.id.asc())
    )
    return list(res.scalars().all())


async def get_excluded_winner_participant_ids(
    db: AsyncSession,
    session_id: int,
    prize_tier_id: int,
    allow_repeat_win: bool,
) -> Set[int]:
    """
    查询需要排他的已中奖参与者 ID 集合（含已作废弃奖者亦不可在同一轮重复抽中）
    """
    stmt = select(WinRecord.participant_id).where(WinRecord.session_id == session_id)
    if allow_repeat_win:
        # NOTE: 即便阳光普照允许跨奖项叠加，同一奖项内仍排他防重
        stmt = stmt.where(WinRecord.prize_tier_id == prize_tier_id)
    res = await db.execute(stmt)
    return set(res.scalars().all())


async def count_valid_wins_for_tier(db: AsyncSession, prize_tier_id: int) -> int:
    """统计某奖项当前有效（含已核销、不含已缺席作废）中奖人数"""
    res = await db.execute(
        select(WinRecord.id).where(
            WinRecord.prize_tier_id == prize_tier_id,
            WinRecord.status.in_(("valid", "redeemed")),
        )
    )
    return len(res.scalars().all())


async def save_win_records(db: AsyncSession, records: List[WinRecord]) -> List[WinRecord]:
    """批量事务写入中奖记录"""
    db.add_all(records)
    await db.commit()
    for item in records:
        await db.refresh(item)
    return records


async def get_win_record(db: AsyncSession, win_record_id: int) -> Optional[WinRecord]:
    """按 ID 获取单条中奖记录"""
    res = await db.execute(select(WinRecord).where(WinRecord.id == win_record_id))
    return res.scalar_one_or_none()


async def mark_win_forfeited(db: AsyncSession, record: WinRecord) -> WinRecord:
    """标记缺席弃奖留痕"""
    record.status = "forfeited"
    await db.commit()
    await db.refresh(record)
    return record


async def redeem_by_code(db: AsyncSession, session_id: int, code: str) -> Optional[WinRecord]:
    """校验并核销 6 位中奖防伪验证码"""
    normalized = code.strip().upper()
    res = await db.execute(
        select(WinRecord).where(
            WinRecord.session_id == session_id,
            WinRecord.redemption_code == normalized,
        )
    )
    record = res.scalar_one_or_none()
    if record is None or record.status != "valid":
        return None
    record.status = "redeemed"
    record.redeemed_at = datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(record)
    return record


async def list_win_details(
    db: AsyncSession,
    session_id: int,
    participant_id: Optional[int] = None,
) -> List[Tuple[WinRecord, PrizeTier, Participant]]:
    """联表查询中奖详情列表"""
    stmt = (
        select(WinRecord, PrizeTier, Participant)
        .join(PrizeTier, WinRecord.prize_tier_id == PrizeTier.id)
        .join(Participant, WinRecord.participant_id == Participant.id)
        .where(WinRecord.session_id == session_id)
        .order_by(WinRecord.id.desc())
    )
    if participant_id is not None:
        stmt = stmt.where(WinRecord.participant_id == participant_id)
    res = await db.execute(stmt)
    return list(res.all())
```

创建 `backend/app/repository/game_repo.py`：

```python
import json
from typing import Any, Dict
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import GameRound


async def archive_game_round(
    db: AsyncSession,
    session_id: int,
    game_type: str,
    summary: Dict[str, Any],
) -> GameRound:
    """
    在游戏回合结束的瞬间执行一次事务落盘，避免游戏高频交互期写库锁表
    """
    entity = GameRound(
        session_id=session_id,
        game_type=game_type,
        status="finished",
        summary_json=json.dumps(summary, ensure_ascii=False),
    )
    db.add(entity)
    await db.commit()
    await db.refresh(entity)
    return entity
```

创建 `backend/app/repository/snapshot_repo.py`：

```python
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.model.entities import EventSession, GameRound, Participant, PrizeTier, WinRecord


async def save_snapshot(db: AsyncSession, snapshot_dir: Path, reason: str) -> Path:
    """
    导出全量状态到带时间戳的本地 JSON 快照文件，提供现场意外断电双保险恢复能力
    """
    snapshot_dir.mkdir(parents=True, exist_ok=True)
    sessions = (await db.execute(select(EventSession))).scalars().all()
    participants = (await db.execute(select(Participant))).scalars().all()
    prizes = (await db.execute(select(PrizeTier))).scalars().all()
    wins = (await db.execute(select(WinRecord))).scalars().all()
    rounds = (await db.execute(select(GameRound))).scalars().all()

    payload: Dict[str, Any] = {
        "reason": reason,
        "created_at": datetime.now(timezone.utc).isoformat(),
        "sessions": [
            {
                "id": s.id,
                "title": s.title,
                "scene_preset": s.scene_preset,
                "join_mode": s.join_mode,
                "entry_pin": s.entry_pin,
                "expected_capacity": s.expected_capacity,
                "allow_join": s.allow_join,
                "preferred_ip": s.preferred_ip,
            }
            for s in sessions
        ],
        "participants": [
            {
                "id": p.id,
                "session_id": p.session_id,
                "lucky_number": p.lucky_number,
                "display_name": p.display_name,
                "group_name": p.group_name,
                "identifier_code": p.identifier_code,
                "camp": p.camp,
                "source": p.source,
                "review_status": p.review_status,
                "session_token": p.session_token,
                "weight_bonus": p.weight_bonus,
            }
            for p in participants
        ],
        "prizes": [
            {
                "id": t.id,
                "session_id": t.session_id,
                "name": t.name,
                "reward_desc": t.reward_desc,
                "total_quota": t.total_quota,
                "batch_size": t.batch_size,
                "allow_repeat_win": t.allow_repeat_win,
                "target_group": t.target_group,
                "visual_theme": t.visual_theme,
                "sort_order": t.sort_order,
            }
            for t in prizes
        ],
        "wins": [
            {
                "id": w.id,
                "session_id": w.session_id,
                "prize_tier_id": w.prize_tier_id,
                "participant_id": w.participant_id,
                "status": w.status,
                "redemption_code": w.redemption_code,
            }
            for w in wins
        ],
        "rounds": [
            {
                "id": r.id,
                "session_id": r.session_id,
                "game_type": r.game_type,
                "status": r.status,
                "summary_json": r.summary_json,
            }
            for r in rounds
        ],
    }

    ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S_%f")
    safe_reason = "".join(ch if ch.isalnum() else "_" for ch in reason)[:24]
    file_path = snapshot_dir / f"snapshot_{ts}_{safe_reason}.json"
    file_path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return file_path


def list_snapshots(snapshot_dir: Path) -> List[str]:
    """列出本地可用快照文件名（按时间倒序）"""
    if not snapshot_dir.exists():
        return []
    return sorted([p.name for p in snapshot_dir.glob("snapshot_*.json")], reverse=True)


async def restore_from_snapshot(db: AsyncSession, snapshot_file: Path) -> None:
    """
    从指定快照文件原子恢复完整场次、名单池、奖项与已开奖进度
    """
    if not snapshot_file.exists():
        raise FileNotFoundError(f"Snapshot not found: {snapshot_file.name}")
    payload = json.loads(snapshot_file.read_text(encoding="utf-8"))

    await db.execute(delete(WinRecord))
    await db.execute(delete(GameRound))
    await db.execute(delete(PrizeTier))
    await db.execute(delete(Participant))
    await db.execute(delete(EventSession))

    for s in payload.get("sessions", []):
        db.add(EventSession(**s))
    for p in payload.get("participants", []):
        db.add(Participant(**p))
    for t in payload.get("prizes", []):
        db.add(PrizeTier(**t))
    for w in payload.get("wins", []):
        db.add(WinRecord(**w))
    for r in payload.get("rounds", []):
        db.add(GameRound(**r))

    await db.commit()
```

- [ ] **Step 4: 创建 `backend/tests/conftest.py` 并运行验证**

创建 `backend/tests/conftest.py`：

```python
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
```

Run: `cd backend && ../.venv/bin/pytest -v`
Expected: PASS (3 passed, fixtures compile cleanly)

- [ ] **Step 5: 提交 ORM 模型、Schema 与 Repository 快照层**

```bash
git add backend/app/model/ backend/app/schema/ backend/app/repository/ backend/tests/conftest.py
git commit -m "feat: implement SQLite WAL models, Pydantic v2 schemas, and JSON snapshot repositories"
```

---

### Task 4: 实现 service 层越权隔离鉴权与多模式名单池管理（含 Excel 导入与审核）

**Files:**
- Create: `backend/app/service/auth_service.py`
- Create: `backend/app/service/roster_service.py`
- Test: `backend/tests/test_auth_and_roster.py`

- [ ] **Step 1: 编写越权拦截、三种入池工作流、Excel 导入与快照恢复的失败测试**

创建 `backend/tests/test_auth_and_roster.py`：

```python
import io
import openpyxl
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.repository import session_repo, snapshot_repo
from app.schema.participant_schema import ParticipantApplyRequest, RosterReviewRequest
from app.schema.session_schema import SessionUpdateRequest
from app.service import auth_service, roster_service


def test_host_admin_verification_blocks_lan_ip_and_bad_token(test_settings: AppSettings) -> None:
    with pytest.raises(PermissionError, match="loopback"):
        auth_service.verify_host_admin(
            client_host="192.168.1.66",
            provided_token=test_settings.host_admin_token,
            settings=test_settings,
        )

    with pytest.raises(PermissionError, match="token"):
        auth_service.verify_host_admin(
            client_host="127.0.0.1",
            provided_token="wrong-token",
            settings=test_settings,
        )

    auth_service.verify_host_admin(
        client_host="127.0.0.1",
        provided_token=test_settings.host_admin_token,
        settings=test_settings,
    )


async def test_excel_import_whitelist_activation_and_manual_review(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(["姓名", "分组", "标识码"])
    ws.append(["林晓峰", "研发中心", "EMP001"])
    ws.append(["陈语桐", "产品设计", "EMP002"])
    buf = io.BytesIO()
    wb.save(buf)

    imported = await roster_service.import_roster_file(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        filename="staff.xlsx",
        raw_bytes=buf.getvalue(),
    )
    assert imported == 2

    active_session = await session_repo.get_or_create_active_session(db_session)
    await session_repo.update_active_session(
        db_session,
        active_session,
        SessionUpdateRequest(
            title="公司年会",
            scene_preset="annual_party",
            join_mode="whitelist_or_apply",
            entry_pin="8866",
            expected_capacity=300,
            allow_join=True,
        ),
    )

    with pytest.raises(ValueError, match="PIN"):
        await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name="林晓峰",
                group_name="研发中心",
                identifier_code="EMP001",
                entry_pin="0000",
            ),
            existing_cookie_token=None,
        )

    matched_p, token1 = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="林晓峰",
            group_name="研发中心",
            identifier_code="EMP001",
            entry_pin="8866",
        ),
        existing_cookie_token=None,
    )
    assert matched_p.review_status == "approved"

    # NOTE: 同一手机携带 Cookie 再次提交应幂等返回已有身份，防止单台手机反复刷号
    same_p, token1_again = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="另一个名字",
            group_name="研发中心",
            identifier_code="EMP999",
            entry_pin="8866",
        ),
        existing_cookie_token=token1,
    )
    assert same_p.id == matched_p.id
    assert token1_again == token1

    guest_p, _ = await roster_service.apply_to_pool(
        db=db_session,
        payload=ParticipantApplyRequest(
            display_name="现场特邀嘉宾",
            group_name="外部嘉宾",
            identifier_code="13900008888",
            entry_pin="8866",
        ),
        existing_cookie_token=None,
    )
    assert guest_p.review_status == "pending"

    reviewed_count = await roster_service.review_applications(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RosterReviewRequest(participant_ids=[guest_p.id], approve=True),
    )
    assert reviewed_count == 1

    snapshots = snapshot_repo.list_snapshots(test_settings.snapshot_dir)
    assert len(snapshots) >= 2
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/pytest tests/test_auth_and_roster.py -v`
Expected: FAIL (`ImportError: cannot import name 'auth_service'`)

- [ ] **Step 3: 实现 `auth_service.py` 与 `roster_service.py`**

创建 `backend/app/service/auth_service.py`：

```python
import hmac
from typing import Optional
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.model.entities import Participant
from app.repository import participant_repo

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
```

创建 `backend/app/service/roster_service.py`：

```python
import csv
import io
import secrets
from typing import List, Optional, Set, Tuple

import openpyxl
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import contains_sensitive_word, mask_identifier, sanitize_plain_text
from app.model.entities import Participant
from app.repository import participant_repo, session_repo, snapshot_repo
from app.schema.participant_schema import (
    ParticipantAdminView,
    ParticipantApplyRequest,
    ParticipantPublicView,
    RosterReviewRequest,
)
from app.service import auth_service


def to_public_view(entity: Participant, online_ids: Set[int]) -> ParticipantPublicView:
    """转换为大屏与手机端公开脱敏视图"""
    return ParticipantPublicView(
        id=entity.id,
        lucky_number=entity.lucky_number,
        display_name=entity.display_name,
        group_name=entity.group_name,
        masked_identifier=mask_identifier(entity.identifier_code),
        camp="blue" if entity.camp == "blue" else "red",
        review_status=entity.review_status,  # type: ignore[arg-type]
        weight_bonus=entity.weight_bonus,
        is_online=entity.id in online_ids,
    )


def to_admin_view(entity: Participant, online_ids: Set[int]) -> ParticipantAdminView:
    """转换为导播控制台完整管理视图"""
    pub = to_public_view(entity, online_ids)
    return ParticipantAdminView(
        **pub.model_dump(),
        raw_identifier=entity.identifier_code,
        source=entity.source,
    )


def _choose_balanced_camp(red_count: int, blue_count: int) -> str:
    return "red" if red_count <= blue_count else "blue"


async def import_roster_file(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    filename: str,
    raw_bytes: bytes,
) -> int:
    """
    导入 Excel (.xlsx) 或 CSV 名单文件进入预设池，导入完成后自动生成本地容灾快照
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    rows_to_insert: List[Tuple[str, str, str]] = []

    if filename.lower().endswith(".csv"):
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        for idx, row in enumerate(reader):
            if not row:
                continue
            first_col = sanitize_plain_text(str(row[0]))
            if idx == 0 and first_col in {"姓名", "昵称", "name", "display_name"}:
                continue
            group_col = sanitize_plain_text(str(row[1])) if len(row) > 1 and row[1] else "默认分组"
            id_col = sanitize_plain_text(str(row[2])) if len(row) > 2 and row[2] else ""
            if first_col:
                rows_to_insert.append((first_col, group_col, id_col))
    else:
        workbook = openpyxl.load_workbook(io.BytesIO(raw_bytes), read_only=True, data_only=True)
        sheet = workbook.active
        if sheet is not None:
            for idx, row in enumerate(sheet.iter_rows(values_only=True)):
                if not row or row[0] is None:
                    continue
                first_col = sanitize_plain_text(str(row[0]))
                if idx == 0 and first_col in {"姓名", "昵称", "name", "display_name"}:
                    continue
                group_col = (
                    sanitize_plain_text(str(row[1]))
                    if len(row) > 1 and row[1] is not None
                    else "默认分组"
                )
                id_col = (
                    sanitize_plain_text(str(row[2])) if len(row) > 2 and row[2] is not None else ""
                )
                if first_col:
                    rows_to_insert.append((first_col, group_col or "默认分组", id_col))
        workbook.close()

    red_count, blue_count = await participant_repo.count_camps(db, active_session.id)
    default_status = (
        "pre_imported" if active_session.join_mode == "whitelist_or_apply" else "approved"
    )

    imported_count = 0
    for name_val, group_val, code_val in rows_to_insert:
        lucky_no = await participant_repo.next_lucky_number(db, active_session.id)
        camp = _choose_balanced_camp(red_count, blue_count)
        if camp == "red":
            red_count += 1
        else:
            blue_count += 1
        entity = Participant(
            session_id=active_session.id,
            lucky_number=lucky_no,
            display_name=name_val[:32],
            group_name=group_val[:32],
            identifier_code=code_val[:32],
            camp=camp,
            source="preset",
            review_status=default_status,
        )
        db.add(entity)
        await db.flush()
        imported_count += 1

    await db.commit()
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="roster_import")
    return imported_count


async def apply_to_pool(
    db: AsyncSession,
    payload: ParticipantApplyRequest,
    existing_cookie_token: Optional[str],
) -> Tuple[Participant, str]:
    """
    处理手机端主动扫码入池申请（内置 Cookie 设备防重刷、敏感词过滤及三种入池审核流转）
    """
    if existing_cookie_token:
        existing = await participant_repo.find_by_token(db, existing_cookie_token)
        if existing is not None:
            return existing, existing_cookie_token

    active_session = await session_repo.get_or_create_active_session(db)
    if not active_session.allow_join:
        raise ValueError("当前入池通道已关闭")

    if active_session.entry_pin:
        if (payload.entry_pin or "").strip() != active_session.entry_pin:
            raise ValueError("入场 4 位 PIN 口令不正确")

    clean_name = sanitize_plain_text(payload.display_name)
    clean_group = sanitize_plain_text(payload.group_name) or "默认分组"
    clean_code = sanitize_plain_text(payload.identifier_code)

    if not clean_name:
        raise ValueError("请输入有效的姓名或昵称")
    if contains_sensitive_word(clean_name) or contains_sensitive_word(clean_group):
        raise ValueError("输入包含不当词汇，请修改后重新提交")

    new_token = secrets.token_urlsafe(24)

    if active_session.join_mode == "whitelist_or_apply":
        matched = await participant_repo.find_preset_whitelist_match(
            db,
            session_id=active_session.id,
            display_name=clean_name,
            identifier_code=clean_code,
        )
        if matched is not None and matched.session_token is None:
            matched.session_token = new_token
            matched.review_status = "approved"
            await db.commit()
            await db.refresh(matched)
            return matched, new_token
        initial_status = "pending"
    elif active_session.join_mode == "manual_review":
        initial_status = "pending"
    else:
        initial_status = "approved"

    red_count, blue_count = await participant_repo.count_camps(db, active_session.id)
    camp = _choose_balanced_camp(red_count, blue_count)
    lucky_no = await participant_repo.next_lucky_number(db, active_session.id)

    created = await participant_repo.create_participant(
        db,
        Participant(
            session_id=active_session.id,
            lucky_number=lucky_no,
            display_name=clean_name,
            group_name=clean_group,
            identifier_code=clean_code,
            camp=camp,
            source="applied",
            review_status=initial_status,
            session_token=new_token,
        ),
    )
    return created, new_token


async def review_applications(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RosterReviewRequest,
) -> int:
    """
    导播或店员在控制台一键通过/驳回入池申请
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    target_status = "approved" if payload.approve else "rejected"
    updated = await participant_repo.batch_update_review_status(
        db,
        session_id=active_session.id,
        participant_ids=payload.participant_ids,
        new_status=target_status,
    )
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="roster_review")
    return updated
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/pytest tests/test_auth_and_roster.py -v`
Expected: PASS (2 passed)

- [ ] **Step 5: 提交安全鉴权与名单池管理服务**

```bash
git add backend/app/service/auth_service.py backend/app/service/roster_service.py backend/tests/test_auth_and_roster.py
git commit -m "feat: implement loopback host auth service and multi-mode roster pool service"
```

---

### Task 5: 实现密码学真随机抽奖引擎、缺席作废即刻补抽与 6 位核销服务

**Files:**
- Create: `backend/app/service/raffle_service.py`
- Test: `backend/tests/test_raffle_service.py`

- [ ] **Step 1: 编写排他抽奖、分组筛选、缺席作废补抽与 6 位防伪核销码的失败测试**

创建 `backend/tests/test_raffle_service.py`：

```python
import pytest
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.schema.participant_schema import ParticipantApplyRequest
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    RaffleDrawRequest,
    RedeemCodeRequest,
)
from app.service import raffle_service, roster_service


async def test_secure_draw_exclusivity_forfeit_redraw_and_redemption(
    db_session: AsyncSession,
    test_settings: AppSettings,
) -> None:
    p_ids = []
    for idx in range(1, 6):
        p, _ = await roster_service.apply_to_pool(
            db=db_session,
            payload=ParticipantApplyRequest(
                display_name=f"员工{idx}",
                group_name="技术部" if idx <= 3 else "市场部",
                identifier_code=f"1380000000{idx}",
            ),
            existing_cookie_token=None,
        )
        p_ids.append(p.id)

    prize = await raffle_service.create_prize(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=PrizeTierCreateRequest(
            name="一等奖",
            reward_desc="旗舰手机",
            total_quota=2,
            batch_size=2,
            allow_repeat_win=False,
            target_group="技术部",
            visual_theme="sphere_3d",
            sort_order=1,
        ),
    )

    winners = await raffle_service.draw_winners(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RaffleDrawRequest(prize_tier_id=prize.id, count=2),
        online_participant_ids=set(),
    )
    assert len(winners) == 2
    assert all(w.group_name == "技术部" for w in winners)
    first_winner = winners[0]
    assert len(first_winner.redemption_code) == 6

    # NOTE: 第一名中奖者现场缺席，点击作废并立刻补抽技术部剩余唯一的第 3 人
    replacement = await raffle_service.forfeit_and_redraw(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=ForfeitRedrawRequest(win_record_id=first_winner.win_record_id),
        online_participant_ids=set(),
    )
    assert replacement.participant_id not in {w.participant_id for w in winners}
    assert replacement.group_name == "技术部"

    # NOTE: 校验门店 6 位核销码一次有效、二次防重拒绝
    redeemed = await raffle_service.redeem_winner_code(
        db=db_session,
        settings=test_settings,
        client_host="127.0.0.1",
        admin_token=test_settings.host_admin_token,
        payload=RedeemCodeRequest(redemption_code=replacement.redemption_code),
    )
    assert redeemed.status == "redeemed"

    with pytest.raises(ValueError, match="核销码无效或已被核销"):
        await raffle_service.redeem_winner_code(
            db=db_session,
            settings=test_settings,
            client_host="127.0.0.1",
            admin_token=test_settings.host_admin_token,
            payload=RedeemCodeRequest(redemption_code=replacement.redemption_code),
        )
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/pytest tests/test_raffle_service.py -v`
Expected: FAIL (`ImportError: cannot import name 'raffle_service'`)

- [ ] **Step 3: 实现 `raffle_service.py`（`secrets.SystemRandom` + Fisher-Yates 加权无放回抽取）**

创建 `backend/app/service/raffle_service.py`：

```python
import secrets
from typing import List, Optional, Set

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import mask_identifier, sanitize_plain_text
from app.model.entities import Participant, PrizeTier, WinRecord
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    PrizeTierView,
    RaffleDrawRequest,
    RedeemCodeRequest,
    WinnerAdminView,
    WinnerPublicView,
)
from app.service import auth_service

# NOTE: 去除易混淆字符 0/O/1/I，便于门店店员与中奖观众肉眼快速核对 6 位防伪码
_REDEMPTION_ALPHABET: str = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
_CRYPTO_RNG = secrets.SystemRandom()


def _generate_redemption_code() -> str:
    return "".join(_CRYPTO_RNG.choice(_REDEMPTION_ALPHABET) for _ in range(6))


def _crypto_weighted_sample_without_replacement(
    candidates: List[Participant],
    draw_count: int,
) -> List[Participant]:
    """
    结合 secrets.SystemRandom 与 Fisher-Yates 洗牌思想执行密码学安全无放回加权抽取
    """
    pool: List[Participant] = list(candidates)
    # NOTE: 先对候选列表执行完整密码学 Fisher-Yates 洗牌消除入池先后顺序偏置
    for idx in range(len(pool) - 1, 0, -1):
        swap_idx = _CRYPTO_RNG.randrange(idx + 1)
        pool[idx], pool[swap_idx] = pool[swap_idx], pool[idx]

    selected: List[Participant] = []
    remaining = pool
    for _ in range(draw_count):
        total_weight = sum(max(1, item.weight_bonus) for item in remaining)
        threshold = _CRYPTO_RNG.randrange(total_weight)
        cumulative = 0
        chosen_index = 0
        for i, candidate in enumerate(remaining):
            cumulative += max(1, candidate.weight_bonus)
            if threshold < cumulative:
                chosen_index = i
                break
        selected.append(remaining[chosen_index])
        remaining.pop(chosen_index)
    return selected


def to_winner_admin_view(record: WinRecord, prize: PrizeTier, person: Participant) -> WinnerAdminView:
    """构建控制台完整中奖视图"""
    return WinnerAdminView(
        win_record_id=record.id,
        prize_tier_id=prize.id,
        prize_name=prize.name,
        reward_desc=prize.reward_desc,
        participant_id=person.id,
        lucky_number=person.lucky_number,
        display_name=person.display_name,
        group_name=person.group_name,
        masked_identifier=mask_identifier(person.identifier_code),
        status=record.status,
        redemption_code=record.redemption_code,
    )


def to_winner_public_view(admin_view: WinnerAdminView) -> WinnerPublicView:
    """剥离核销码生成大屏安全公开视图"""
    data = admin_view.model_dump(exclude={"redemption_code"})
    return WinnerPublicView(**data)


async def create_prize(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: PrizeTierCreateRequest,
) -> PrizeTierView:
    """创建新奖项并触发快照备份"""
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    entity = await raffle_repo.create_prize_tier(
        db,
        PrizeTier(
            session_id=active_session.id,
            name=sanitize_plain_text(payload.name),
            reward_desc=sanitize_plain_text(payload.reward_desc),
            total_quota=payload.total_quota,
            batch_size=min(payload.batch_size, payload.total_quota),
            allow_repeat_win=payload.allow_repeat_win,
            target_group=sanitize_plain_text(payload.target_group) if payload.target_group else None,
            visual_theme=payload.visual_theme,
            sort_order=payload.sort_order,
        ),
    )
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="create_prize")
    return PrizeTierView(
        id=entity.id,
        name=entity.name,
        reward_desc=entity.reward_desc,
        total_quota=entity.total_quota,
        drawn_count=0,
        batch_size=entity.batch_size,
        allow_repeat_win=entity.allow_repeat_win,
        target_group=entity.target_group,
        visual_theme=entity.visual_theme,  # type: ignore[arg-type]
        sort_order=entity.sort_order,
    )


async def list_prizes_with_progress(db: AsyncSession, session_id: int) -> List[PrizeTierView]:
    """获取奖项列表及当前有效已抽人数"""
    tiers = await raffle_repo.list_prize_tiers(db, session_id)
    views: List[PrizeTierView] = []
    for item in tiers:
        drawn = await raffle_repo.count_valid_wins_for_tier(db, item.id)
        views.append(
            PrizeTierView(
                id=item.id,
                name=item.name,
                reward_desc=item.reward_desc,
                total_quota=item.total_quota,
                drawn_count=drawn,
                batch_size=item.batch_size,
                allow_repeat_win=item.allow_repeat_win,
                target_group=item.target_group,
                visual_theme=item.visual_theme,  # type: ignore[arg-type]
                sort_order=item.sort_order,
            )
        )
    return views


async def draw_winners(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RaffleDrawRequest,
    online_participant_ids: Set[int],
) -> List[WinnerAdminView]:
    """
    执行服务端权威密码学安全开奖，并自动落盘容灾快照
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    prize = await raffle_repo.get_prize_tier(db, payload.prize_tier_id)
    if prize is None or prize.session_id != active_session.id:
        raise ValueError("所选奖项不存在")

    current_valid = await raffle_repo.count_valid_wins_for_tier(db, prize.id)
    remaining_quota = prize.total_quota - current_valid
    if remaining_quota <= 0:
        raise ValueError(f"奖项【{prize.name}】名额已全部抽完")

    requested_count = payload.count if payload.count is not None else prize.batch_size
    actual_draw_count = min(requested_count, remaining_quota)

    approved_pool = await participant_repo.list_participants(
        db, session_id=active_session.id, status_filter="approved"
    )
    excluded_ids = await raffle_repo.get_excluded_winner_participant_ids(
        db,
        session_id=active_session.id,
        prize_tier_id=prize.id,
        allow_repeat_win=prize.allow_repeat_win,
    )

    candidate_whitelist = (
        set(payload.candidate_participant_ids)
        if payload.candidate_participant_ids is not None
        else None
    )

    eligible: List[Participant] = []
    for person in approved_pool:
        if person.id in excluded_ids:
            continue
        if prize.target_group and person.group_name != prize.target_group:
            continue
        if payload.require_currently_online and person.id not in online_participant_ids:
            continue
        if candidate_whitelist is not None and person.id not in candidate_whitelist:
            continue
        eligible.append(person)

    if not eligible:
        raise ValueError("当前符合条件的可抽取候选人数为 0")

    actual_draw_count = min(actual_draw_count, len(eligible))
    chosen_people = _crypto_weighted_sample_without_replacement(eligible, actual_draw_count)

    new_records = [
        WinRecord(
            session_id=active_session.id,
            prize_tier_id=prize.id,
            participant_id=person.id,
            status="valid",
            redemption_code=_generate_redemption_code(),
        )
        for person in chosen_people
    ]
    saved_records = await raffle_repo.save_win_records(db, new_records)
    await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason=f"draw_prize_{prize.id}")

    person_map = {p.id: p for p in chosen_people}
    return [to_winner_admin_view(rec, prize, person_map[rec.participant_id]) for rec in saved_records]


async def forfeit_and_redraw(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: ForfeitRedrawRequest,
    online_participant_ids: Set[int],
) -> WinnerAdminView:
    """
    现场中奖者缺席时一键作废原记录（留痕可查）并自动补抽 1 人
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    record = await raffle_repo.get_win_record(db, payload.win_record_id)
    if record is None or record.status != "valid":
        raise ValueError("该中奖记录不存在或无法作废")

    await raffle_repo.mark_win_forfeited(db, record)
    replacements = await draw_winners(
        db=db,
        settings=settings,
        client_host=client_host,
        admin_token=admin_token,
        payload=RaffleDrawRequest(
            prize_tier_id=record.prize_tier_id,
            count=1,
            require_currently_online=payload.require_currently_online,
        ),
        online_participant_ids=online_participant_ids,
    )
    return replacements[0]


async def redeem_winner_code(
    db: AsyncSession,
    settings: AppSettings,
    client_host: Optional[str],
    admin_token: Optional[str],
    payload: RedeemCodeRequest,
) -> WinnerAdminView:
    """
    验证并核销中奖者手机上的 6 位动态防伪核销码
    """
    auth_service.verify_host_admin(client_host, admin_token, settings)
    active_session = await session_repo.get_or_create_active_session(db)
    record = await raffle_repo.redeem_by_code(db, active_session.id, payload.redemption_code)
    if record is None:
        raise ValueError("核销码无效或已被核销")

    details = await raffle_repo.list_win_details(db, active_session.id, record.participant_id)
    for rec, prize, person in details:
        if rec.id == record.id:
            await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="redeem_ticket")
            return to_winner_admin_view(rec, prize, person)
    raise ValueError("核销记录关联详情缺失")
```

- [ ] **Step 4: 运行测试确认通过**

Run: `cd backend && ../.venv/bin/pytest tests/test_raffle_service.py -v`
Expected: PASS (1 passed)

- [ ] **Step 5: 提交真随机抽奖与缺席补抽/核销服务**

```bash
git add backend/app/service/raffle_service.py backend/tests/test_raffle_service.py
git commit -m "feat: add cryptographically secure raffle engine with forfeit redraw and redemption code"
```

---

### Task 6: 实现非对称广播抑制中心、三大 MVP 互动游戏状态机与 FastAPI 四大网关路由

**Files:**
- Create: `backend/app/service/broadcast_hub.py`
- Create: `backend/app/service/game_engine_service.py`
- Create: `backend/app/api/__init__.py`
- Create: `backend/app/api/dependencies.py`
- Create: `backend/app/api/admin_router.py`
- Create: `backend/app/api/stage_router.py`
- Create: `backend/app/api/participant_router.py`
- Create: `backend/app/api/ws_gateway.py`
- Create: `backend/app/main.py`
- Test: `backend/tests/test_game_and_ws.py`

- [ ] **Step 1: 编写三大游戏内存削峰、非对称广播与 API/WebSocket 全链路测试**

创建 `backend/tests/test_game_and_ws.py`：

```python
from pathlib import Path
from fastapi.testclient import TestClient

from app.core.config import AppSettings
from app.main import create_app


def test_full_api_security_and_three_mvp_games(tmp_path: Path) -> None:
    settings = AppSettings(
        host="127.0.0.1",
        port=8765,
        db_path=tmp_path / "e2e.db",
        snapshot_dir=tmp_path / "snapshots",
        frontend_dist_dir=tmp_path / "dist",
        host_admin_token="e2e-admin-secret",
    )
    app = create_app(custom_settings=settings)

    with TestClient(app) as client:
        # 1. 未携带 Host Token 调用控制台接口必须被 403 拦截
        forbidden_resp = client.get("/api/v1/admin/dashboard")
        assert forbidden_resp.status_code == 403

        # 2. 本机握手换取 HttpOnly Host Cookie
        boot_resp = client.post(
            "/api/v1/admin/bootstrap-cookie",
            headers={"X-Bootstrap-Token": "e2e-admin-secret"},
        )
        assert boot_resp.status_code == 200
        assert "lan_host_token" in boot_resp.cookies

        dash_resp = client.get("/api/v1/admin/dashboard")
        assert dash_resp.status_code == 200

        # 3. 两名观众扫码入池（自动均衡分入红、蓝阵营）
        p1_client = TestClient(app)
        r1 = p1_client.post(
            "/api/v1/participant/apply",
            json={"display_name": "红方选手", "group_name": "一队", "identifier_code": "13800012222"},
        )
        assert r1.status_code == 200
        assert r1.json()["participant"]["camp"] == "red"

        p2_client = TestClient(app)
        r2 = p2_client.post(
            "/api/v1/participant/apply",
            json={"display_name": "蓝方选手", "group_name": "二队", "identifier_code": "13900013333"},
        )
        assert r2.status_code == 200
        assert r2.json()["participant"]["camp"] == "blue"

        # 4. 启动一站到底淘汰赛，红方答对、蓝方答错 -> 幸存者仅剩红方 1 人
        q_resp = client.post(
            "/api/v1/admin/game/command",
            json={
                "action": "quiz_push_question",
                "question": {
                    "prompt": "纯局域网千人会场推荐子网掩码是？",
                    "options": ["/24", "/22", "/30"],
                    "correct_index": 1,
                    "time_limit_sec": 8,
                },
            },
        )
        assert q_resp.status_code == 200

        with p1_client.websocket_connect("/ws/participant") as ws1, p2_client.websocket_connect(
            "/ws/participant"
        ) as ws2:
            ws1.send_json({"type": "quiz_answer", "option_index": 1})
            ws2.send_json({"type": "quiz_answer", "option_index": 0})
            ws1.send_json({"type": "ping"})
            assert ws1.receive_json()["type"] == "pong"

        reveal_resp = client.post(
            "/api/v1/admin/game/command",
            json={"action": "quiz_reveal_answer"},
        )
        assert reveal_resp.status_code == 200
        assert reveal_resp.json()["survivor_count"] == 1

        # 5. 启动红蓝大拔河，红方上报 200ms 聚合连击 -> 结算后红方胜出并解锁双倍抽奖权重
        client.post("/api/v1/admin/game/command", json={"action": "tug_start", "duration_sec": 30})
        with p1_client.websocket_connect("/ws/participant") as ws1:
            ws1.send_json({"type": "tug_batch", "delta": 18})
            ws1.send_json({"type": "ping"})
            ws1.receive_json()

        finish_tug = client.post(
            "/api/v1/admin/game/command",
            json={"action": "tug_finish", "double_winner_camp_weight": True},
        )
        assert finish_tug.status_code == 200
        assert finish_tug.json()["red_score"] == 18

        me_after_tug = p1_client.get("/api/v1/participant/me").json()
        assert me_after_tug["participant"]["weight_bonus"] == 2

        # 6. 开启星光弹幕墙与福袋雨 -> 发弹幕 + 定格弹幕抽锦鲤 + 抢福袋
        client.post(
            "/api/v1/admin/game/command",
            json={"action": "lucky_bag_start", "bag_reward_quota": 1},
        )
        with p1_client.websocket_connect("/ws/participant") as ws1:
            ws1.send_json({"type": "send_barrage", "content": "祝大家新年快乐万事胜意"})
            ws1.send_json({"type": "grab_bag"})
            bag_msg = ws1.receive_json()
            assert bag_msg["type"] == "bag_result"
            assert bag_msg["won"] is True

        freeze_resp = client.post(
            "/api/v1/admin/game/command",
            json={"action": "freeze_barrage_draw"},
        )
        assert freeze_resp.status_code == 200
        assert freeze_resp.json()["frozen_winner"]["content"] == "祝大家新年快乐万事胜意"
```

- [ ] **Step 2: 运行测试确认失败**

Run: `cd backend && ../.venv/bin/pytest tests/test_game_and_ws.py -v`
Expected: FAIL (`ModuleNotFoundError: No module named 'app.main'`)

- [ ] **Step 3: 实现 `broadcast_hub.py`（大屏 15Hz vs 手机 1Hz 预序列化字节流非对称广播）与 `game_engine_service.py`**

创建 `backend/app/service/broadcast_hub.py`：

```python
import asyncio
import json
from typing import Any, Dict, Set
from fastapi import WebSocket

from app.core.logger import get_logger

logger = get_logger(__name__)


class AsymmetricBroadcastHub:
    """
    千人级局域网非对称广播抑制中心：
    - 大屏连接 (1~2 个本机窗口) 独享 15Hz 高刷完整状态与弹幕帧
    - 手机连接 (500~1000 个 Wi-Fi 终端) 仅在状态变更或 1Hz 心跳时接收单次预序列化极简字节流 (<64B)，
      并在中奖/抢福袋瞬间执行 O(1) 精准单播，砍掉 95% 无效局域网下行包
    """

    def __init__(self) -> None:
        self._stage_sockets: Set[WebSocket] = set()
        self._admin_sockets: Set[WebSocket] = set()
        self._participant_sockets: Dict[int, Set[WebSocket]] = {}

    @property
    def online_participant_ids(self) -> Set[int]:
        """当前保持活跃 WebSocket 连接的参与者 ID 集合"""
        return {pid for pid, conns in self._participant_sockets.items() if conns}

    async def register_stage(self, ws: WebSocket) -> None:
        """注册大屏连接"""
        await ws.accept()
        self._stage_sockets.add(ws)

    def unregister_stage(self, ws: WebSocket) -> None:
        """移除大屏连接"""
        self._stage_sockets.discard(ws)

    async def register_admin(self, ws: WebSocket) -> None:
        """注册控制台连接"""
        await ws.accept()
        self._admin_sockets.add(ws)

    def unregister_admin(self, ws: WebSocket) -> None:
        """移除控制台连接"""
        self._admin_sockets.discard(ws)

    async def register_participant(self, participant_id: int, ws: WebSocket) -> None:
        """注册参与者手机长连接"""
        await ws.accept()
        self._participant_sockets.setdefault(participant_id, set()).add(ws)

    def unregister_participant(self, participant_id: int, ws: WebSocket) -> None:
        """移除参与者手机连接（注意：仅移除在线态，绝不影响 SQLite 持久化入池抽奖资格）"""
        conns = self._participant_sockets.get(participant_id)
        if conns is not None:
            conns.discard(ws)
            if not conns:
                self._participant_sockets.pop(participant_id, None)

    async def broadcast_to_stage(self, payload: Dict[str, Any]) -> None:
        """向大屏推送高帧率渲染消息"""
        if not self._stage_sockets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await self._send_text_fanout(self._stage_sockets, raw_text)

    async def broadcast_to_admin(self, payload: Dict[str, Any]) -> None:
        """向导播控制台推送审核提醒与实时计数"""
        if not self._admin_sockets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await self._send_text_fanout(self._admin_sockets, raw_text)

    async def broadcast_compact_to_participants(self, compact_payload: Dict[str, Any]) -> None:
        """
        单次预序列化 JSON 字符串后扇出给全部在线手机，避免 1000 次重复 json.dumps CPU 开销
        """
        all_sockets = [
            ws for socket_set in self._participant_sockets.values() for ws in socket_set
        ]
        if not all_sockets:
            return
        pre_serialized = json.dumps(compact_payload, ensure_ascii=False, separators=(",", ":"))
        await asyncio.gather(
            *(self._safe_send_text(ws, pre_serialized) for ws in all_sockets),
            return_exceptions=True,
        )

    async def unicast_to_participant(self, participant_id: int, payload: Dict[str, Any]) -> None:
        """中奖或拆福袋结果精准单播给目标手机"""
        targets = list(self._participant_sockets.get(participant_id, ()))
        if not targets:
            return
        raw_text = json.dumps(payload, ensure_ascii=False)
        await asyncio.gather(
            *(self._safe_send_text(ws, raw_text) for ws in targets),
            return_exceptions=True,
        )

    async def _send_text_fanout(self, sockets: Set[WebSocket], raw_text: str) -> None:
        snapshot = list(sockets)
        await asyncio.gather(
            *(self._safe_send_text(ws, raw_text) for ws in snapshot),
            return_exceptions=True,
        )

    async def _safe_send_text(self, ws: WebSocket, raw_text: str) -> None:
        try:
            await ws.send_text(raw_text)
        except (RuntimeError, OSError) as exc:
            logger.debug("WebSocket send skipped for disconnected peer: %s", exc)
```

创建 `backend/app/service/game_engine_service.py`：

```python
from collections import deque
import secrets
from typing import Deque, Dict, List, Optional, Set

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import AppSettings
from app.core.sensitive_filter import contains_sensitive_word, sanitize_plain_text
from app.model.entities import Participant
from app.repository import game_repo, participant_repo, session_repo, snapshot_repo
from app.schema.game_schema import (
    BarrageItemView,
    GameDirectorCommand,
    GameType,
    LeaderboardEntry,
    StageGameStateView,
)
from app.service import auth_service

_RNG = secrets.SystemRandom()


class InMemoryGameEngine:
    """
    千人级内存高频游戏状态机：
    所有答题、200ms 拔河增量分、弹幕与福袋扣减均在单进程事件循环内无锁原子执行，
    彻底规避高频交互期的 SQLite 磁盘 I/O 争用
    """

    def __init__(self) -> None:
        self.active_game: GameType = "idle"
        self.phase: str = "idle"
        self._participant_meta: Dict[int, tuple[str, str, str]] = {}

        # 一站到底状态
        self._survivor_ids: Set[int] = set()
        self._quiz_initialized: bool = False
        self._question_prompt: str = ""
        self._question_options: List[str] = []
        self._correct_index: int = 0
        self._revealed_answer: Optional[int] = None
        self._current_answers: Dict[int, int] = {}

        # 红蓝大拔河状态
        self._red_score: int = 0
        self._blue_score: int = 0
        self._individual_tug_scores: Dict[int, int] = {}

        # 星光弹幕墙与天降福袋雨状态
        self._barrage_seq: int = 0
        self._barrages: Deque[BarrageItemView] = deque(maxlen=40)
        self._frozen_winner: Optional[BarrageItemView] = None
        self._remaining_bags: int = 0
        self._bag_claimed_pids: Set[int] = set()

    def sync_roster_cache(self, participants: List[Participant]) -> None:
        """同步已通过审核的参与者元数据至内存字典，供 O(1) 计分使用"""
        self._participant_meta = {
            p.id: (p.display_name, p.group_name, p.camp)
            for p in participants
            if p.review_status == "approved"
        }

    def register_single_approved(self, person: Participant) -> None:
        """新审核通过或免审入池时增量同步"""
        if person.review_status == "approved":
            self._participant_meta[person.id] = (person.display_name, person.group_name, person.camp)

    async def execute_director_command(
        self,
        db: AsyncSession,
        settings: AppSettings,
        client_host: Optional[str],
        admin_token: Optional[str],
        cmd: GameDirectorCommand,
    ) -> StageGameStateView:
        """处理导播控制台游戏状态切换与回合结算指令"""
        auth_service.verify_host_admin(client_host, admin_token, settings)
        active_session = await session_repo.get_or_create_active_session(db)
        approved = await participant_repo.list_participants(db, active_session.id, "approved")
        self.sync_roster_cache(approved)

        if cmd.action == "reset_to_idle":
            self.active_game = "idle"
            self.phase = "idle"
            self._quiz_initialized = False

        elif cmd.action == "switch_game" and cmd.game_type:
            self.active_game = cmd.game_type
            self.phase = "ready"
            if cmd.game_type == "survivor_quiz":
                self._survivor_ids = set(self._participant_meta.keys())
                self._quiz_initialized = True
                self._revealed_answer = None

        elif cmd.action == "quiz_push_question" and cmd.question:
            self.active_game = "survivor_quiz"
            if not self._quiz_initialized or not self._survivor_ids:
                self._survivor_ids = set(self._participant_meta.keys())
                self._quiz_initialized = True
            self.phase = "answering"
            self._question_prompt = sanitize_plain_text(cmd.question.prompt)
            self._question_options = [sanitize_plain_text(opt) for opt in cmd.question.options]
            self._correct_index = cmd.question.correct_index
            self._revealed_answer = None
            self._current_answers.clear()

        elif cmd.action == "quiz_reveal_answer":
            if self.active_game == "survivor_quiz" and self.phase == "answering":
                self.phase = "revealed"
                self._revealed_answer = self._correct_index
                self._survivor_ids = {
                    pid
                    for pid in self._survivor_ids
                    if self._current_answers.get(pid) == self._correct_index
                }
                await game_repo.archive_game_round(
                    db,
                    session_id=active_session.id,
                    game_type="survivor_quiz",
                    summary={
                        "question": self._question_prompt,
                        "survivor_count": len(self._survivor_ids),
                        "survivor_ids": sorted(self._survivor_ids),
                    },
                )

        elif cmd.action == "tug_start":
            self.active_game = "tug_of_war"
            self.phase = "running"
            self._red_score = 0
            self._blue_score = 0
            self._individual_tug_scores.clear()

        elif cmd.action == "tug_finish":
            self.active_game = "tug_of_war"
            self.phase = "finished"
            winning_camp = "red" if self._red_score >= self._blue_score else "blue"
            if cmd.double_winner_camp_weight and (self._red_score > 0 or self._blue_score > 0):
                await participant_repo.boost_camp_weight(db, active_session.id, winning_camp)
            await game_repo.archive_game_round(
                db,
                session_id=active_session.id,
                game_type="tug_of_war",
                summary={
                    "red_score": self._red_score,
                    "blue_score": self._blue_score,
                    "winning_camp": winning_camp,
                },
            )
            await snapshot_repo.save_snapshot(db, settings.snapshot_dir, reason="tug_finish")

        elif cmd.action == "lucky_bag_start":
            self.active_game = "barrage_lucky_bag"
            self.phase = "raining"
            self._remaining_bags = cmd.bag_reward_quota
            self._bag_claimed_pids.clear()
            self._frozen_winner = None

        elif cmd.action == "freeze_barrage_draw":
            self.active_game = "barrage_lucky_bag"
            self.phase = "frozen"
            if self._barrages:
                self._frozen_winner = _RNG.choice(list(self._barrages))

        return self.build_stage_state()

    def handle_quiz_answer(self, participant_id: int, option_index: int) -> bool:
        """处理一站到底观众单次点选提交（仅幸存者在答题期内首次提交有效）"""
        if self.active_game != "survivor_quiz" or self.phase != "answering":
            return False
        if participant_id not in self._survivor_ids or participant_id in self._current_answers:
            return False
        if 0 <= option_index < len(self._question_options):
            self._current_answers[participant_id] = option_index
            return True
        return False

    def handle_tug_batch(self, participant_id: int, delta: int) -> bool:
        """
        处理手机端 200ms 聚合上报的拔河增量分（对单包设置上限阈值防抓包篡改秒杀）
        """
        if self.active_game != "tug_of_war" or self.phase != "running":
            return False
        meta = self._participant_meta.get(participant_id)
        if meta is None:
            return False
        # NOTE: 人类在 200ms 窗口内正常触控上限不超过 25 次，超出部分直接截断防脚本作弊
        clamped_delta = max(1, min(int(delta), 25))
        camp = meta[2]
        if camp == "blue":
            self._blue_score += clamped_delta
        else:
            self._red_score += clamped_delta
        self._individual_tug_scores[participant_id] = (
            self._individual_tug_scores.get(participant_id, 0) + clamped_delta
        )
        return True

    def handle_barrage(self, participant_id: int, raw_content: str) -> Optional[BarrageItemView]:
        """净化并校验弹幕内容，写入环形队列供大屏飘屏与定格抽奖"""
        meta = self._participant_meta.get(participant_id)
        if meta is None:
            return None
        cleaned = sanitize_plain_text(raw_content)[:48]
        if not cleaned or contains_sensitive_word(cleaned):
            return None
        self._barrage_seq += 1
        item = BarrageItemView(
            barrage_id=self._barrage_seq,
            participant_id=participant_id,
            display_name=meta[0],
            content=cleaned,
        )
        self._barrages.append(item)
        return item

    def handle_grab_lucky_bag(self, participant_id: int) -> bool:
        """服务端权威判定天降福袋抢夺结果，每人每轮限中 1 次且严格控制总配额"""
        if self.active_game != "barrage_lucky_bag" or self.phase != "raining":
            return False
        if participant_id not in self._participant_meta:
            return False
        if self._remaining_bags <= 0 or participant_id in self._bag_claimed_pids:
            return False
        self._remaining_bags -= 1
        self._bag_claimed_pids.add(participant_id)
        return True

    def build_compact_mobile_frame(self) -> dict:
        """生成 <64 Bytes 级别的手机端 1Hz 极简同步帧"""
        return {
            "t": "sync",
            "g": self.active_game,
            "p": self.phase,
            "sc": len(self._survivor_ids),
            "oc": len(self._question_options),
            "r": self._red_score,
            "b": self._blue_score,
            "lb": self._remaining_bags,
        }

    def build_stage_state(self) -> StageGameStateView:
        """构建大屏 15Hz 完整舞台渲染状态"""
        red_board: List[LeaderboardEntry] = []
        blue_board: List[LeaderboardEntry] = []
        for pid, score in self._individual_tug_scores.items():
            meta = self._participant_meta.get(pid)
            if meta is None:
                continue
            entry = LeaderboardEntry(
                participant_id=pid,
                display_name=meta[0],
                group_name=meta[1],
                score=score,
            )
            if meta[2] == "blue":
                blue_board.append(entry)
            else:
                red_board.append(entry)

        red_board.sort(key=lambda x: x.score, reverse=True)
        blue_board.sort(key=lambda x: x.score, reverse=True)

        option_counts: Dict[int, int] = {}
        for ans_idx in self._current_answers.values():
            option_counts[ans_idx] = option_counts.get(ans_idx, 0) + 1

        return StageGameStateView(
            active_game=self.active_game,
            phase=self.phase,
            survivor_count=len(self._survivor_ids),
            question_prompt=self._question_prompt,
            question_options=self._question_options,
            revealed_answer_index=self._revealed_answer,
            survivor_ids=sorted(self._survivor_ids),
            red_score=self._red_score,
            blue_score=self._blue_score,
            red_top5=red_board[:5],
            blue_top5=blue_board[:5],
            recent_barrages=list(self._barrages)[-15:],
            frozen_winner=self._frozen_winner,
            remaining_lucky_bags=self._remaining_bags,
            option_counts=option_counts,
        )
```

- [ ] **Step 4: 实现 `api/` 四大网关路由与 `main.py` 入口（严禁在 `api` 层直接操作数据库）**

创建空文件 `backend/app/api/__init__.py`，随后创建 `backend/app/api/dependencies.py`：

```python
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
```

创建 `backend/app/api/admin_router.py`：

```python
from pathlib import Path
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Cookie, Depends, File, Header, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import extract_client_host, get_app_settings, get_db
from app.core.config import AppSettings
from app.repository import participant_repo, raffle_repo, session_repo, snapshot_repo
from app.schema.game_schema import GameDirectorCommand, StageGameStateView
from app.schema.participant_schema import ParticipantAdminView, RosterReviewRequest
from app.schema.raffle_schema import (
    ForfeitRedrawRequest,
    PrizeTierCreateRequest,
    PrizeTierView,
    RaffleDrawRequest,
    RedeemCodeRequest,
    WinnerAdminView,
)
from app.schema.session_schema import SessionResponse, SessionUpdateRequest
from app.service import auth_service, network_service, raffle_service, roster_service

router = APIRouter(prefix="/api/v1/admin", tags=["admin"])
HOST_COOKIE_NAME = "lan_host_token"


class SnapshotRestoreRequest(BaseModel):
    """快照恢复请求"""

    snapshot_name: str


def _translate_service_error(exc: Exception) -> HTTPException:
    if isinstance(exc, PermissionError):
        return HTTPException(status_code=403, detail=str(exc))
    return HTTPException(status_code=400, detail=str(exc))


@router.post("/bootstrap-cookie")
async def bootstrap_host_cookie(
    request: Request,
    response: Response,
    x_bootstrap_token: Optional[str] = Header(default=None),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, bool]:
    """
    本机桌面主控窗口启动握手，将进程环境变量密钥转换为安全 HttpOnly Cookie，避免前端存储敏感 Token
    """
    try:
        auth_service.verify_host_admin(extract_client_host(request), x_bootstrap_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    response.set_cookie(
        key=HOST_COOKIE_NAME,
        value=settings.host_admin_token,
        httponly=True,
        samesite="lax",
        path="/",
    )
    return {"authenticated": True}


@router.get("/dashboard")
async def get_admin_dashboard(
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """获取导播控制台全景聚合看板数据"""
    try:
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    game_engine = request.app.state.game_engine
    session_obj = await session_repo.get_or_create_active_session(db)
    participants = await participant_repo.list_participants(db, session_obj.id)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    online_ids = hub.online_participant_ids
    return {
        "session": SessionResponse(
            id=session_obj.id,
            title=session_obj.title,
            scene_preset=session_obj.scene_preset,  # type: ignore[arg-type]
            join_mode=session_obj.join_mode,  # type: ignore[arg-type]
            has_entry_pin=bool(session_obj.entry_pin),
            entry_pin_preview=session_obj.entry_pin,
            expected_capacity=session_obj.expected_capacity,
            allow_join=session_obj.allow_join,
            preferred_ip=session_obj.preferred_ip,
        ),
        "network": net_report,
        "roster": [roster_service.to_admin_view(p, online_ids) for p in participants],
        "prizes": prizes,
        "winners": [raffle_service.to_winner_admin_view(w, t, p) for w, t, p in win_rows],
        "game": game_engine.build_stage_state(),
        "online_count": len(online_ids),
        "snapshots": snapshot_repo.list_snapshots(settings.snapshot_dir),
    }


@router.put("/session", response_model=SessionResponse)
async def update_session_config(
    payload: SessionUpdateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> SessionResponse:
    """更新场次入池模式、PIN 口令与首选网卡 IP"""
    try:
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    session_obj = await session_repo.get_or_create_active_session(db)
    updated = await session_repo.update_active_session(db, session_obj, payload)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=updated.expected_capacity,
        preferred_ip=updated.preferred_ip,
    )
    await request.app.state.broadcast_hub.broadcast_to_stage(
        {"type": "session_updated", "title": updated.title, "join_url": net_report.join_url}
    )
    return SessionResponse(
        id=updated.id,
        title=updated.title,
        scene_preset=updated.scene_preset,  # type: ignore[arg-type]
        join_mode=updated.join_mode,  # type: ignore[arg-type]
        has_entry_pin=bool(updated.entry_pin),
        entry_pin_preview=updated.entry_pin,
        expected_capacity=updated.expected_capacity,
        allow_join=updated.allow_join,
        preferred_ip=updated.preferred_ip,
    )


@router.post("/roster/import-excel")
async def import_roster_excel(
    request: Request,
    file: UploadFile = File(...),
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, int]:
    """上传并导入 Excel/CSV 名单"""
    raw_bytes = await file.read()
    try:
        count = await roster_service.import_roster_file(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            filename=file.filename or "roster.xlsx",
            raw_bytes=raw_bytes,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await request.app.state.broadcast_hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"imported_count": count}


@router.post("/roster/review")
async def review_roster_applications(
    payload: RosterReviewRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, int]:
    """批量通过或驳回现场入池申请"""
    try:
        updated = await roster_service.review_applications(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    hub = request.app.state.broadcast_hub
    for pid in payload.participant_ids:
        await hub.unicast_to_participant(
            pid,
            {"type": "review_result", "approved": payload.approve},
        )
    await hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"updated_count": updated}


@router.post("/prizes", response_model=PrizeTierView)
async def create_prize_endpoint(
    payload: PrizeTierCreateRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> PrizeTierView:
    """新增奖项"""
    try:
        return await raffle_service.create_prize(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


@router.post("/raffle/draw", response_model=List[WinnerAdminView])
async def draw_raffle_winners(
    payload: RaffleDrawRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> List[WinnerAdminView]:
    """执行服务端权威开奖，向大屏广播脱敏定格卡片，并向中奖手机精准单播 6 位防伪核销码"""
    hub = request.app.state.broadcast_hub
    try:
        winners = await raffle_service.draw_winners(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
            online_participant_ids=hub.online_participant_ids,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage(
        {
            "type": "raffle_winners",
            "winners": [raffle_service.to_winner_public_view(w).model_dump() for w in winners],
        }
    )
    for win in winners:
        await hub.unicast_to_participant(
            win.participant_id,
            {
                "type": "personal_win",
                "ticket": {
                    "win_record_id": win.win_record_id,
                    "prize_name": win.prize_name,
                    "reward_desc": win.reward_desc,
                    "status": win.status,
                    "redemption_code": win.redemption_code,
                },
            },
        )
    return winners


@router.post("/raffle/forfeit-redraw", response_model=WinnerAdminView)
async def forfeit_and_redraw_endpoint(
    payload: ForfeitRedrawRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> WinnerAdminView:
    """缺席作废并立刻补抽 1 人"""
    hub = request.app.state.broadcast_hub
    try:
        replacement = await raffle_service.forfeit_and_redraw(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
            online_participant_ids=hub.online_participant_ids,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage(
        {
            "type": "raffle_winners",
            "winners": [raffle_service.to_winner_public_view(replacement).model_dump()],
        }
    )
    await hub.unicast_to_participant(
        replacement.participant_id,
        {
            "type": "personal_win",
            "ticket": {
                "win_record_id": replacement.win_record_id,
                "prize_name": replacement.prize_name,
                "reward_desc": replacement.reward_desc,
                "status": replacement.status,
                "redemption_code": replacement.redemption_code,
            },
        },
    )
    return replacement


@router.post("/raffle/redeem", response_model=WinnerAdminView)
async def redeem_code_endpoint(
    payload: RedeemCodeRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> WinnerAdminView:
    """核销 6 位中奖验证码"""
    try:
        return await raffle_service.redeem_winner_code(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            payload=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc


@router.post("/game/command", response_model=StageGameStateView)
async def control_game_endpoint(
    payload: GameDirectorCommand,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> StageGameStateView:
    """导播切换与控制三大互动游戏"""
    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    try:
        state_view = await engine.execute_director_command(
            db=db,
            settings=settings,
            client_host=extract_client_host(request),
            admin_token=lan_host_token,
            cmd=payload,
        )
    except (PermissionError, ValueError) as exc:
        raise _translate_service_error(exc) from exc

    await hub.broadcast_to_stage({"type": "game_state", "state": state_view.model_dump()})
    await hub.broadcast_compact_to_participants(engine.build_compact_mobile_frame())
    return state_view


@router.post("/snapshots/restore")
async def restore_snapshot_endpoint(
    payload: SnapshotRestoreRequest,
    request: Request,
    lan_host_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, bool]:
    """一键从本地时间戳快照恢复全部现场进度"""
    try:
        auth_service.verify_host_admin(extract_client_host(request), lan_host_token, settings)
    except PermissionError as exc:
        raise _translate_service_error(exc) from exc

    safe_name = Path(payload.snapshot_name).name
    target_path = settings.snapshot_dir / safe_name
    try:
        await snapshot_repo.restore_from_snapshot(db, target_path)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc

    await request.app.state.broadcast_hub.broadcast_to_stage({"type": "roster_refreshed"})
    return {"restored": True}
```

创建 `backend/app/api/stage_router.py`：

```python
from typing import Any, Dict
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_app_settings, get_db
from app.core.config import AppSettings
from app.repository import participant_repo, raffle_repo, session_repo
from app.service import network_service, raffle_service, roster_service

router = APIRouter(prefix="/api/v1/stage", tags=["stage"])


@router.get("/init")
async def get_stage_initial_state(
    request: Request,
    db: AsyncSession = Depends(get_db),
    settings: AppSettings = Depends(get_app_settings),
) -> Dict[str, Any]:
    """大屏投影端只读初始化同步接口（全部标识均已脱敏且不含核销码）"""
    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    session_obj = await session_repo.get_or_create_active_session(db)
    approved = await participant_repo.list_participants(db, session_obj.id, "approved")
    engine.sync_roster_cache(approved)
    prizes = await raffle_service.list_prizes_with_progress(db, session_obj.id)
    win_rows = await raffle_repo.list_win_details(db, session_obj.id)
    net_report = network_service.build_network_health_report(
        port=settings.port,
        expected_capacity=session_obj.expected_capacity,
        preferred_ip=session_obj.preferred_ip,
    )

    online_ids = hub.online_participant_ids
    return {
        "title": session_obj.title,
        "scene_preset": session_obj.scene_preset,
        "allow_join": session_obj.allow_join,
        "join_url": net_report.join_url,
        "participants": [roster_service.to_public_view(p, online_ids) for p in approved],
        "prizes": prizes,
        "recent_winners": [
            raffle_service.to_winner_public_view(raffle_service.to_winner_admin_view(w, t, p))
            for w, t, p in win_rows[:20]
        ],
        "game": engine.build_stage_state(),
    }
```

创建 `backend/app/api/participant_router.py`：

```python
from typing import Optional
from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.dependencies import get_db
from app.repository import raffle_repo, session_repo
from app.schema.participant_schema import (
    ParticipantApplyRequest,
    ParticipantMeResponse,
    ParticipantSelfTicket,
)
from app.service import auth_service, roster_service

router = APIRouter(prefix="/api/v1/participant", tags=["participant"])
PARTICIPANT_COOKIE_NAME = "lan_participant_token"


@router.get("/me", response_model=ParticipantMeResponse)
async def get_participant_me(
    request: Request,
    lan_participant_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeResponse:
    """
    手机端锁屏重亮或页面刷新后静默恢复持久化入池资格与个人中奖核销券
    """
    session_obj = await session_repo.get_or_create_active_session(db)
    person = await auth_service.resolve_participant_by_cookie(db, lan_participant_token)
    if person is None or person.session_id != session_obj.id:
        return ParticipantMeResponse(
            joined=False,
            session_title=session_obj.title,
            allow_join=session_obj.allow_join,
            require_pin=bool(session_obj.entry_pin),
        )

    hub = request.app.state.broadcast_hub
    win_rows = await raffle_repo.list_win_details(db, session_obj.id, person.id)
    tickets = [
        ParticipantSelfTicket(
            win_record_id=rec.id,
            prize_name=prize.name,
            reward_desc=prize.reward_desc,
            status=rec.status,
            redemption_code=rec.redemption_code,
        )
        for rec, prize, _ in win_rows
    ]
    return ParticipantMeResponse(
        joined=True,
        participant=roster_service.to_public_view(person, hub.online_participant_ids),
        tickets=tickets,
        session_title=session_obj.title,
        allow_join=session_obj.allow_join,
        require_pin=bool(session_obj.entry_pin),
    )


@router.post("/apply", response_model=ParticipantMeResponse)
async def apply_participant_join(
    payload: ParticipantApplyRequest,
    request: Request,
    response: Response,
    lan_participant_token: Optional[str] = Cookie(default=None),
    db: AsyncSession = Depends(get_db),
) -> ParticipantMeResponse:
    """提交现场扫码入池申请并写入 HttpOnly 会话绑定 Cookie"""
    try:
        person, token = await roster_service.apply_to_pool(
            db=db,
            payload=payload,
            existing_cookie_token=lan_participant_token,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    response.set_cookie(
        key=PARTICIPANT_COOKIE_NAME,
        value=token,
        httponly=True,
        samesite="lax",
        max_age=86400,
        path="/",
    )

    hub = request.app.state.broadcast_hub
    engine = request.app.state.game_engine
    pub_view = roster_service.to_public_view(person, hub.online_participant_ids)

    if person.review_status == "approved":
        engine.register_single_approved(person)
        await hub.broadcast_to_stage(
            {"type": "participant_joined", "participant": pub_view.model_dump()}
        )
    else:
        await hub.broadcast_to_admin(
            {"type": "pending_review", "participant": pub_view.model_dump()}
        )

    session_obj = await session_repo.get_or_create_active_session(db)
    return ParticipantMeResponse(
        joined=True,
        participant=pub_view,
        tickets=[],
        session_title=session_obj.title,
        allow_join=session_obj.allow_join,
        require_pin=bool(session_obj.entry_pin),
    )
```

创建 `backend/app/api/ws_gateway.py`：

```python
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.api.admin_router import HOST_COOKIE_NAME
from app.api.participant_router import PARTICIPANT_COOKIE_NAME
from app.service import auth_service

router = APIRouter(tags=["websocket"])


@router.websocket("/ws/stage")
async def stage_websocket(websocket: WebSocket) -> None:
    """大屏投影 15Hz 订阅通道"""
    hub = websocket.app.state.broadcast_hub
    await hub.register_stage(websocket)
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        hub.unregister_stage(websocket)


@router.websocket("/ws/admin")
async def admin_websocket(websocket: WebSocket) -> None:
    """导播控制台管理通知通道（强制校验本机回环与 Host Cookie）"""
    settings = websocket.app.state.settings
    client_host = websocket.client.host if websocket.client else None
    host_token = websocket.cookies.get(HOST_COOKIE_NAME)
    try:
        auth_service.verify_host_admin(client_host, host_token, settings)
    except PermissionError:
        await websocket.close(code=1008)
        return

    hub = websocket.app.state.broadcast_hub
    await hub.register_admin(websocket)
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "ping":
                await websocket.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        hub.unregister_admin(websocket)


@router.websocket("/ws/participant")
async def participant_websocket(websocket: WebSocket) -> None:
    """局域网手机端游戏交互手柄长连接通道"""
    cookie_token = websocket.cookies.get(PARTICIPANT_COOKIE_NAME)
    session_factory = websocket.app.state.session_factory
    async with session_factory() as db:
        person = await auth_service.resolve_participant_by_cookie(db, cookie_token)
        if person is None:
            await websocket.close(code=1008)
            return
        participant_id = person.id
        if person.review_status == "approved":
            websocket.app.state.game_engine.register_single_approved(person)

    hub = websocket.app.state.broadcast_hub
    engine = websocket.app.state.game_engine
    await hub.register_participant(participant_id, websocket)
    await websocket.send_json(engine.build_compact_mobile_frame())

    try:
        while True:
            data = await websocket.receive_json()
            msg_type = data.get("type")
            if msg_type == "ping":
                await websocket.send_json({"type": "pong"})
            elif msg_type == "quiz_answer":
                engine.handle_quiz_answer(participant_id, int(data.get("option_index", -1)))
            elif msg_type == "tug_batch":
                engine.handle_tug_batch(participant_id, int(data.get("delta", 0)))
            elif msg_type == "send_barrage":
                item = engine.handle_barrage(participant_id, str(data.get("content", "")))
                if item is not None:
                    await hub.broadcast_to_stage(
                        {"type": "new_barrage", "barrage": item.model_dump()}
                    )
            elif msg_type == "grab_bag":
                won = engine.handle_grab_lucky_bag(participant_id)
                await websocket.send_json(
                    {
                        "type": "bag_result",
                        "won": won,
                        "remaining": engine.build_stage_state().remaining_lucky_bags,
                    }
                )
    except WebSocketDisconnect:
        pass
    finally:
        hub.unregister_participant(participant_id, websocket)
```

创建 `backend/app/main.py`：

```python
import asyncio
from contextlib import asynccontextmanager, suppress
from typing import AsyncGenerator, Optional

from fastapi import FastAPI
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
import uvicorn

from app.api import admin_router, participant_router, stage_router, ws_gateway
from app.core.config import AppSettings, get_settings
from app.core.logger import get_logger
from app.core.system_tuning import ensure_high_file_descriptor_limit
from app.model.base import Base, create_session_factory, create_wal_async_engine
import app.model.entities  # noqa: F401
from app.service.broadcast_hub import AsymmetricBroadcastHub
from app.service.game_engine_service import InMemoryGameEngine

logger = get_logger(__name__)


async def _asymmetric_tick_loop(
    hub: AsymmetricBroadcastHub,
    engine: InMemoryGameEngine,
) -> None:
    """
    后台非对称节流广播协程：
    - 每 66ms (约 15Hz) 向大屏同步活跃游戏舞台帧
    - 每 15 个 tick (约 1Hz) 向全量在线手机同步一次 <64B 极简进度帧
    """
    tick_counter = 0
    while True:
        await asyncio.sleep(0.066)
        tick_counter += 1
        if engine.active_game != "idle":
            await hub.broadcast_to_stage(
                {"type": "game_state", "state": engine.build_stage_state().model_dump()}
            )
            if tick_counter % 15 == 0:
                await hub.broadcast_compact_to_participants(engine.build_compact_mobile_frame())


def create_app(custom_settings: Optional[AppSettings] = None) -> FastAPI:
    """创建并装配 FastAPI 局域网权威服务端实例"""
    settings = custom_settings or get_settings()

    @asynccontextmanager
    async def lifespan(app_instance: FastAPI) -> AsyncGenerator[None, None]:
        ensure_high_file_descriptor_limit(65535)
        db_engine = create_wal_async_engine(settings.db_path)
        async with db_engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)

        app_instance.state.settings = settings
        app_instance.state.db_engine = db_engine
        app_instance.state.session_factory = create_session_factory(db_engine)
        app_instance.state.broadcast_hub = AsymmetricBroadcastHub()
        app_instance.state.game_engine = InMemoryGameEngine()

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

    app.include_router(admin_router.router)
    app.include_router(stage_router.router)
    app.include_router(participant_router.router)
    app.include_router(ws_gateway.router)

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
    uvicorn.run("app.main:app", host=cfg.host, port=cfg.port, workers=1, log_level="info")
```

- [ ] **Step 5: 运行全套后端测试确认 100% 通过并提交**

Run: `cd backend && ../.venv/bin/pytest -v`
Expected: PASS (7 passed across 4 test files)

```bash
git add backend/app/service/broadcast_hub.py backend/app/service/game_engine_service.py backend/app/api/ backend/app/main.py backend/tests/test_game_and_ws.py
git commit -m "feat: implement asymmetric broadcast hub, three MVP game engines, and FastAPI routers"
```

---

### Task 7: 初始化 React + TypeScript + Vite 分包工程、领域类型与核心自定义 Hooks

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/tsconfig.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/index.html`
- Create: `frontend/src/styles/global.css`
- Create: `frontend/src/types/domain.ts`
- Create: `frontend/src/services/api-client.ts`
- Create: `frontend/src/hooks/use-lan-web-socket.ts`
- Create: `frontend/src/hooks/use-game-throttle-render.ts`
- Create: `frontend/src/hooks/use-participant-session.ts`
- Create: `frontend/src/hooks/use-raffle-controller.ts`
- Create: `frontend/src/hooks/use-dual-screen.ts`
- Test: `frontend/src/test/bundle-and-hooks.test.ts`

- [ ] **Step 1: 创建 `frontend/package.json`、`tsconfig.json`、`vite.config.ts` 与纯离线 `index.html`**

`frontend/package.json`:

```json
{
  "name": "lan-raffle-frontend",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port 5173",
    "build": "tsc --noEmit && vite build",
    "test": "vitest run"
  },
  "dependencies": {
    "@tauri-apps/api": "^2.2.0",
    "qrcode": "^1.5.4",
    "react": "^19.0.0",
    "react-dom": "^19.0.0",
    "three": "^0.172.0"
  },
  "devDependencies": {
    "@types/node": "^22.10.0",
    "@types/qrcode": "^1.5.5",
    "@types/react": "^19.0.0",
    "@types/react-dom": "^19.0.0",
    "@types/three": "^0.172.0",
    "@vitejs/plugin-react": "^4.3.4",
    "typescript": "^5.7.2",
    "vite": "^6.0.5",
    "vitest": "^2.1.8"
  }
}
```

`frontend/tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "useDefineForClassFields": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "noEmit": true,
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noFallthroughCasesInSwitch": true
  },
  "include": ["src"]
}
```

`frontend/vite.config.ts`:

```typescript
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// NOTE: 将 three 独立拆包，配合路由级 React.lazy 确保手机端 H5 首屏绝不加载 3D 引擎，Gzip 严格 < 120KB
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8765',
      '/ws': {
        target: 'ws://127.0.0.1:8765',
        ws: true,
      },
    },
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'stage-three-vendor'
          }
          if (id.includes('node_modules/qrcode')) {
            return 'stage-qr-vendor'
          }
          if (id.includes('node_modules/react')) {
            return 'core-react-vendor'
          }
          return undefined
        },
      },
    },
  },
})
```

`frontend/index.html`（100% 离线自包含，零外部 CDN 或 Google Fonts 引用）：

```html
<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
    <title>局域网现场互动抽奖系统</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 2: 安装前端依赖并创建离线全局样式与领域类型**

Run: `cd frontend && pnpm install`
Expected: 依赖安装成功，退出码为 0。

创建 `frontend/src/styles/global.css`：

```css
:root {
  --bg-dark: #0b1020;
  --bg-panel: #151c33;
  --bg-card: #1e2846;
  --accent-gold: #f5b942;
  --accent-red: #ef4444;
  --accent-blue: #3b82f6;
  --accent-green: #10b981;
  --text-main: #f8fafc;
  --text-muted: #94a3b8;
  --border-subtle: rgba(255, 255, 255, 0.12);
}

* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

body {
  font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
  background-color: var(--bg-dark);
  color: var(--text-main);
  -webkit-tap-highlight-color: transparent;
  user-select: none;
}

button {
  cursor: pointer;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  transition: transform 0.1s ease, opacity 0.15s ease;
}

button:active {
  transform: scale(0.97);
}

input,
select {
  background: var(--bg-dark);
  color: var(--text-main);
  border: 1px solid var(--border-subtle);
  border-radius: 8px;
  padding: 10px 12px;
  font-size: 14px;
}

@keyframes pulseBreath {
  0%, 100% { transform: scale(1); box-shadow: 0 0 12px rgba(245, 185, 66, 0.35); }
  50% { transform: scale(1.04); box-shadow: 0 0 26px rgba(245, 185, 66, 0.85); }
}

.breathing-badge {
  animation: pulseBreath 1.8s infinite ease-in-out;
}
```

创建 `frontend/src/types/domain.ts`：

```typescript
export type ScenePreset = 'annual_party' | 'campus_event' | 'store_promo'
export type JoinMode = 'open' | 'whitelist_or_apply' | 'manual_review'
export type CampType = 'red' | 'blue'
export type ReviewStatus = 'pre_imported' | 'pending' | 'approved' | 'rejected'
export type VisualTheme = 'sphere_3d' | 'lucky_wheel'
export type ActiveGameType = 'idle' | 'survivor_quiz' | 'tug_of_war' | 'barrage_lucky_bag'

export interface NetworkInterfaceInfo {
  name: string
  ip: string
  netmask: string
  cidr_prefix: number
  usable_hosts: number
  is_wireless: boolean
}

export interface NetworkHealthReport {
  interfaces: NetworkInterfaceInfo[]
  selected_ip: string
  join_url: string
  warnings: string[]
}

export interface SessionConfig {
  id: number
  title: string
  scene_preset: ScenePreset
  join_mode: JoinMode
  has_entry_pin: boolean
  entry_pin_preview?: string | null
  expected_capacity: number
  allow_join: boolean
  preferred_ip?: string | null
}

export interface ParticipantPublic {
  id: number
  lucky_number: string
  display_name: string
  group_name: string
  masked_identifier: string
  camp: CampType
  review_status: ReviewStatus
  weight_bonus: number
  is_online: boolean
}

export interface ParticipantAdmin extends ParticipantPublic {
  raw_identifier: string
  source: string
}

export interface ParticipantSelfTicket {
  win_record_id: number
  prize_name: string
  reward_desc: string
  status: string
  redemption_code: string
}

export interface ParticipantMePayload {
  joined: boolean
  participant?: ParticipantPublic | null
  tickets: ParticipantSelfTicket[]
  session_title: string
  allow_join: boolean
  require_pin: boolean
}

export interface PrizeTierItem {
  id: number
  name: string
  reward_desc: string
  total_quota: number
  drawn_count: number
  batch_size: number
  allow_repeat_win: boolean
  target_group?: string | null
  visual_theme: VisualTheme
  sort_order: number
}

export interface WinnerPublic {
  win_record_id: number
  prize_tier_id: number
  prize_name: string
  reward_desc: string
  participant_id: number
  lucky_number: string
  display_name: string
  group_name: string
  masked_identifier: string
  status: string
}

export interface WinnerAdmin extends WinnerPublic {
  redemption_code: string
}

export interface LeaderboardEntry {
  participant_id: number
  display_name: string
  group_name: string
  score: number
}

export interface BarrageItem {
  barrage_id: number
  participant_id: number
  display_name: string
  content: string
}

export interface StageGameState {
  active_game: ActiveGameType
  phase: string
  survivor_count: number
  question_prompt: string
  question_options: string[]
  revealed_answer_index?: number | null
  survivor_ids: number[]
  red_score: number
  blue_score: number
  red_top5: LeaderboardEntry[]
  blue_top5: LeaderboardEntry[]
  recent_barrages: BarrageItem[]
  frozen_winner?: BarrageItem | null
  remaining_lucky_bags: number
  option_counts: Record<number, number>
}

export interface CompactMobileSyncFrame {
  t: 'sync'
  g: ActiveGameType
  p: string
  sc: number
  oc: number
  r: number
  b: number
  lb: number
}

export interface AdminDashboardPayload {
  session: SessionConfig
  network: NetworkHealthReport
  roster: ParticipantAdmin[]
  prizes: PrizeTierItem[]
  winners: WinnerAdmin[]
  game: StageGameState
  online_count: number
  snapshots: string[]
}
```

- [ ] **Step 3: 编写随机抖动退避重连算法与分包隔离的失败测试**

创建 `frontend/src/test/bundle-and-hooks.test.ts`：

```typescript
import { describe, expect, it } from 'vitest'
import { computeJitterReconnectDelay } from '../hooks/use-lan-web-socket'

describe('useLanWebSocket jitter backoff', () => {
  it('adds 500ms~2500ms jitter to prevent 1000-client reconnect thundering herd', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const delay = computeJitterReconnectDelay(attempt)
      expect(delay).toBeGreaterThanOrEqual(500)
      expect(delay).toBeLessThanOrEqual(8500)
    }
  })
})
```

Run: `cd frontend && pnpm test`
Expected: FAIL (`Cannot find module '../hooks/use-lan-web-socket'`)

- [ ] **Step 4: 实现 `api-client.ts` 与五大核心单一职责自定义 Hooks**

创建 `frontend/src/services/api-client.ts`：

```typescript
/**
 * 发起携带 HttpOnly Cookie 的同源/本机 JSON 请求，不在前端存储任何明文密钥
 * @param path 接口路径
 * @param init 请求配置
 * @returns 解析后的响应对象
 */
export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  if (!(init?.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  const response = await fetch(path, {
    ...init,
    headers,
    credentials: 'include',
  })
  if (!response.ok) {
    const errBody = await response.json().catch(() => ({ detail: response.statusText }))
    throw new Error(errBody.detail || `HTTP ${response.status}`)
  }
  return (await response.json()) as T
}
```

创建 `frontend/src/hooks/use-lan-web-socket.ts`：

```typescript
import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_BASE_BACKOFF_MS = 6000
const MIN_JITTER_MS = 500
const JITTER_SPAN_MS = 2000
const HEARTBEAT_INTERVAL_MS = 15000

/**
 * 计算带 500~2500ms 随机抖动的重连等待时间，避免千人会场 Wi-Fi 闪断后引发同步重连雪崩
 * @param attempt 当前连续重连次数
 * @returns 毫秒级延迟时间
 */
export function computeJitterReconnectDelay(attempt: number): number {
  const expBase = Math.min(MAX_BASE_BACKOFF_MS, Math.pow(1.6, attempt) * 400)
  const jitter = MIN_JITTER_MS + Math.floor(Math.random() * JITTER_SPAN_MS)
  return Math.round(expBase + jitter)
}

interface UseLanWebSocketOptions {
  channelPath: '/ws/stage' | '/ws/admin' | '/ws/participant'
  enabled?: boolean
  onMessage: (payload: Record<string, unknown>) => void
}

/**
 * 管理局域网多频道 WebSocket 连接生命周期、心跳保活与平滑抖动重连
 * @param options 频道与消息回调配置
 * @returns 连接状态与 JSON 消息发送方法
 */
export function useLanWebSocket({
  channelPath,
  enabled = true,
  onMessage,
}: UseLanWebSocketOptions) {
  const [connected, setConnected] = useState<boolean>(false)
  const wsRef = useRef<WebSocket | null>(null)
  const callbackRef = useRef(onMessage)
  callbackRef.current = onMessage

  useEffect(() => {
    if (!enabled) {
      return undefined
    }
    let unmounted = false
    let retryAttempt = 0
    let reconnectTimer: number | undefined
    let heartbeatTimer: number | undefined

    const connect = () => {
      if (unmounted) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = new WebSocket(`${protocol}//${window.location.host}${channelPath}`)
      wsRef.current = socket

      socket.onopen = () => {
        retryAttempt = 0
        setConnected(true)
        heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }))
          }
        }, HEARTBEAT_INTERVAL_MS)
      }

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>
          if (parsed.type !== 'pong') {
            callbackRef.current(parsed)
          }
        } catch {
          // NOTE: 忽略异常格式帧，确保长连接不因单条脏数据中断
        }
      }

      socket.onclose = () => {
        setConnected(false)
        if (heartbeatTimer !== undefined) {
          window.clearInterval(heartbeatTimer)
        }
        if (!unmounted) {
          const delay = computeJitterReconnectDelay(retryAttempt)
          retryAttempt += 1
          reconnectTimer = window.setTimeout(connect, delay)
        }
      }
    }

    connect()

    return () => {
      unmounted = true
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer)
      if (heartbeatTimer !== undefined) window.clearInterval(heartbeatTimer)
      wsRef.current?.close()
    }
  }, [channelPath, enabled])

  const sendJson = useCallback((data: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data))
    }
  }, [])

  return { connected, sendJson }
}
```

创建 `frontend/src/hooks/use-game-throttle-render.ts`：

```typescript
import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 使用 requestAnimationFrame 将后端高频推送合并到显示器刷新周期，防止大屏高频重排卡顿
 * @param initialValue 初始渲染状态
 * @returns 节流后的渲染状态与异步入队更新函数
 */
export function useGameThrottleRender<T>(initialValue: T) {
  const [renderedState, setRenderedState] = useState<T>(initialValue)
  const pendingRef = useRef<T | null>(null)
  const rafIdRef = useRef<number | null>(null)

  const scheduleUpdate = useCallback((nextValue: T) => {
    pendingRef.current = nextValue
    if (rafIdRef.current === null) {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null
        if (pendingRef.current !== null) {
          setRenderedState(pendingRef.current)
        }
      })
    }
  }, [])

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
      }
    }
  }, [])

  return { renderedState, scheduleUpdate }
}
```

创建 `frontend/src/hooks/use-participant-session.ts`：

```typescript
import { useCallback, useEffect, useState } from 'react'
import { requestJson } from '../services/api-client'
import type { ParticipantMePayload, ParticipantSelfTicket } from '../types/domain'

/**
 * 管理手机端持久化入池资格恢复（防息屏锁屏误踢）、主动申请提交与个人中奖券列表
 * @returns 参与者会话状态与入池动作方法
 */
export function useParticipantSession() {
  const [sessionState, setSessionState] = useState<ParticipantMePayload | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [errorMsg, setErrorMsg] = useState<string>('')

  const refreshMe = useCallback(async () => {
    try {
      const data = await requestJson<ParticipantMePayload>('/api/v1/participant/me')
      setSessionState(data)
      setErrorMsg('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '网络请求失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshMe()
    // NOTE: 手机从息屏锁屏唤醒回到前台时主动同步一次最新审核与开奖凭证
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshMe()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [refreshMe])

  const submitJoinApplication = useCallback(
    async (input: {
      display_name: string
      group_name: string
      identifier_code: string
      entry_pin?: string
    }) => {
      setErrorMsg('')
      const res = await requestJson<ParticipantMePayload>('/api/v1/participant/apply', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      setSessionState(res)
    },
    [],
  )

  const appendTicket = useCallback((ticket: ParticipantSelfTicket) => {
    setSessionState((prev) => {
      if (!prev) return prev
      const exists = prev.tickets.some((item) => item.win_record_id === ticket.win_record_id)
      if (exists) return prev
      return { ...prev, tickets: [ticket, ...prev.tickets] }
    })
  }, [])

  return {
    sessionState,
    loading,
    errorMsg,
    refreshMe,
    submitJoinApplication,
    appendTicket,
  }
}
```

创建 `frontend/src/hooks/use-raffle-controller.ts`：

```typescript
import { useCallback, useState } from 'react'
import { requestJson } from '../services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '../types/domain'

/**
 * 封装导播台奖项创建、服务端真随机抽取、缺席作废即刻补抽与 6 位核销码验证逻辑
 * @param onStateChanged 状态变更后刷新看板回调
 * @returns 抽奖执行状态与操作方法集
 */
export function useRaffleController(onStateChanged: () => Promise<void>) {
  const [drawing, setDrawing] = useState<boolean>(false)
  const [lastDrawnWinners, setLastDrawnWinners] = useState<WinnerAdmin[]>([])

  const createPrize = useCallback(
    async (input: {
      name: string
      reward_desc: string
      total_quota: number
      batch_size: number
      allow_repeat_win: boolean
      target_group?: string
      visual_theme: VisualTheme
    }) => {
      await requestJson<PrizeTierItem>('/api/v1/admin/prizes', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      await onStateChanged()
    },
    [onStateChanged],
  )

  const executeDraw = useCallback(
    async (params: {
      prize_tier_id: number
      count?: number
      require_currently_online: boolean
      candidate_participant_ids?: number[]
    }) => {
      setDrawing(true)
      try {
        const winners = await requestJson<WinnerAdmin[]>('/api/v1/admin/raffle/draw', {
          method: 'POST',
          body: JSON.stringify(params),
        })
        setLastDrawnWinners(winners)
        await onStateChanged()
        return winners
      } finally {
        setDrawing(false)
      }
    },
    [onStateChanged],
  )

  const forfeitAndRedraw = useCallback(
    async (winRecordId: number, requireCurrentlyOnline: boolean) => {
      const replacement = await requestJson<WinnerAdmin>('/api/v1/admin/raffle/forfeit-redraw', {
        method: 'POST',
        body: JSON.stringify({
          win_record_id: winRecordId,
          require_currently_online: requireCurrentlyOnline,
        }),
      })
      setLastDrawnWinners([replacement])
      await onStateChanged()
      return replacement
    },
    [onStateChanged],
  )

  const redeemTicketCode = useCallback(
    async (code: string) => {
      const redeemed = await requestJson<WinnerAdmin>('/api/v1/admin/raffle/redeem', {
        method: 'POST',
        body: JSON.stringify({ redemption_code: code }),
      })
      await onStateChanged()
      return redeemed
    },
    [onStateChanged],
  )

  return {
    drawing,
    lastDrawnWinners,
    createPrize,
    executeDraw,
    forfeitAndRedraw,
    redeemTicketCode,
  }
}
```

创建 `frontend/src/hooks/use-dual-screen.ts`：

```typescript
import { useCallback, useState } from 'react'

/**
 * 封装 Tauri v2 原生副屏投影投放能力；在普通浏览器联调环境下平滑回退至独立弹窗
 * @returns 大屏窗口投放状态与触发方法
 */
export function useDualScreen() {
  const [stageOpened, setStageOpened] = useState<boolean>(false)

  const launchStageScreen = useCallback(async () => {
    const isTauriEnv = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
    if (isTauriEnv) {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('open_stage_on_secondary_monitor')
      setStageOpened(true)
      return
    }
    window.open(`${window.location.origin}/#/stage`, 'lan_raffle_stage', 'width=1280,height=720')
    setStageOpened(true)
  }, [])

  return { stageOpened, launchStageScreen }
}
```

- [ ] **Step 5: 运行 Vitest 测试确认通过并提交**

Run: `cd frontend && pnpm test`
Expected: PASS (1 passed)

```bash
git add frontend/
git commit -m "feat: initialize frontend Vite code-splitting config, types, and core React hooks"
```

---

### Task 8: 实现手机端 `<120KB` 纯离线 H5 视图（扫码入池、双模无陀螺仪手柄与防伪核销券）

**Files:**
- Create: `frontend/src/pages/mobile-page/join-apply-form.tsx`
- Create: `frontend/src/pages/mobile-page/win-ticket-modal.tsx`
- Create: `frontend/src/pages/mobile-page/mobile-game-pad.tsx`
- Create: `frontend/src/pages/mobile-page/index.tsx`

- [ ] **Step 1: 创建入池申请表单组件 `join-apply-form.tsx` 与动态呼吸核销券弹窗 `win-ticket-modal.tsx`**

创建 `frontend/src/pages/mobile-page/join-apply-form.tsx`：

```tsx
import { FormEvent, useState } from 'react'

interface JoinApplyFormProps {
  sessionTitle: string
  allowJoin: boolean
  requirePin: boolean
  onSubmit: (data: {
    display_name: string
    group_name: string
    identifier_code: string
    entry_pin?: string
  }) => Promise<void>
}

/**
 * 手机端纯离线扫码主动入池申请表单
 * @param props 场次入池控制参数与提交回调
 * @returns 入池表单视图
 */
export function JoinApplyForm({
  sessionTitle,
  allowJoin,
  requirePin,
  onSubmit,
}: JoinApplyFormProps) {
  const [displayName, setDisplayName] = useState<string>('')
  const [groupName, setGroupName] = useState<string>('')
  const [identifierCode, setIdentifierCode] = useState<string>('')
  const [entryPin, setEntryPin] = useState<string>('')
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [localError, setLocalError] = useState<string>('')

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!displayName.trim()) {
      setLocalError('请填写您的姓名或昵称')
      return
    }
    setSubmitting(true)
    setLocalError('')
    try {
      await onSubmit({
        display_name: displayName.trim(),
        group_name: groupName.trim() || '现场观众',
        identifier_code: identifierCode.trim(),
        entry_pin: requirePin ? entryPin.trim() : undefined,
      })
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '提交失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div style={{ maxWidth: 420, margin: '28px auto', padding: '0 16px' }}>
      <div
        style={{
          background: 'var(--bg-panel)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-subtle)',
        }}
      >
        <h1 style={{ fontSize: 22, marginBottom: 8, color: 'var(--accent-gold)' }}>
          {sessionTitle}
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          连入现场局域网即可免安装参与抽奖与实时互动游戏
        </p>

        {!allowJoin ? (
          <div style={{ padding: 16, background: 'var(--bg-card)', borderRadius: 10 }}>
            当前主持人已暂停新成员入池，请留意大屏通知。
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input
              placeholder="姓名 / 昵称（必填）"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <input
              placeholder="部门 / 班级 / 战队（选填）"
              maxLength={24}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <input
              placeholder="工号 / 学号 / 手机号后4位或小票号（选填）"
              maxLength={24}
              value={identifierCode}
              onChange={(e) => setIdentifierCode(e.target.value)}
            />
            {requirePin && (
              <input
                placeholder="请输入大屏公布的四位数字口令"
                maxLength={4}
                inputMode="numeric"
                value={entryPin}
                onChange={(e) => setEntryPin(e.target.value)}
              />
            )}
            {localError && (
              <div style={{ color: 'var(--accent-red)', fontSize: 13 }}>{localError}</div>
            )}
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '14px 0',
                fontSize: 16,
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              {submitting ? '正在进入奖池...' : '立即加入抽奖池'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
```

创建 `frontend/src/pages/mobile-page/win-ticket-modal.tsx`：

```tsx
import type { ParticipantSelfTicket } from '../../types/domain'

interface WinTicketModalProps {
  tickets: ParticipantSelfTicket[]
}

/**
 * 展示个人中奖结果及带动态呼吸防伪效果的 6 位核销验证码
 * @param props 个人中奖凭证列表
 * @returns 中奖核销卡片列表
 */
export function WinTicketModal({ tickets }: WinTicketModalProps) {
  if (tickets.length === 0) {
    return null
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
      {tickets.map((ticket) => (
        <div
          key={ticket.win_record_id}
          className="breathing-badge"
          style={{
            background: 'linear-gradient(135deg, #3b2a0a, #1e2846)',
            border: '2px solid var(--accent-gold)',
            borderRadius: 14,
            padding: 16,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--accent-gold)', fontWeight: 700 }}>
            恭喜中奖 · 请出示此动态防伪核销码领奖
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, margin: '6px 0' }}>
            {ticket.prize_name} {ticket.reward_desc ? `· ${ticket.reward_desc}` : ''}
          </div>
          <div
            style={{
              letterSpacing: 6,
              fontSize: 28,
              fontWeight: 900,
              color: '#fff',
              background: 'rgba(0,0,0,0.35)',
              padding: '8px 12px',
              borderRadius: 10,
              display: 'inline-block',
            }}
          >
            {ticket.redemption_code}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
            状态：{ticket.status === 'redeemed' ? '已核销领奖' : '待现场核销（截图无效）'}
          </div>
        </div>
      ))}
    </div>
  )
}
```

- [ ] **Step 2: 创建双模无陀螺仪游戏手柄组件 `mobile-game-pad.tsx`（含 `200ms` 拔河本地微批上报）**

创建 `frontend/src/pages/mobile-page/mobile-game-pad.tsx`：

```tsx
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CampType, CompactMobileSyncFrame } from '../../types/domain'

interface MobileGamePadProps {
  camp: CampType
  syncFrame: CompactMobileSyncFrame
  bagNotice: string
  onSendWs: (payload: Record<string, unknown>) => void
}

const OPTION_LABELS = ['A', 'B', 'C', 'D']
const TUG_BATCH_WINDOW_MS = 200

/**
 * 手机端现场互动游戏手柄：
 * 采用触控连击与左右滑屏等效交互替代 DeviceMotionEvent，彻底规避 iOS 局域网 HTTP 禁用陀螺仪陷阱
 * @param props 阵营、1Hz 同步帧与上行 WebSocket 回调
 * @returns 动态切换的游戏操控界面
 */
export function MobileGamePad({ camp, syncFrame, bagNotice, onSendWs }: MobileGamePadProps) {
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null)
  const [localCombo, setLocalCombo] = useState<number>(0)
  const [barrageInput, setBarrageInput] = useState<string>('')
  const pendingDeltaRef = useRef<number>(0)
  const touchStartXRef = useRef<number | null>(null)

  // NOTE: 每进入新一轮答题自动清空上一题本地选中态
  useEffect(() => {
    if (syncFrame.p === 'answering') {
      setSelectedQuizIdx(null)
    }
  }, [syncFrame.p, syncFrame.oc])

  // NOTE: 200ms 微批窗口合并拔河点击与滑屏增量，将千人并发上行服务端 QPS 降低 80% 以上
  useEffect(() => {
    if (syncFrame.g !== 'tug_of_war' || syncFrame.p !== 'running') {
      pendingDeltaRef.current = 0
      return undefined
    }
    const timer = window.setInterval(() => {
      if (pendingDeltaRef.current > 0) {
        onSendWs({ type: 'tug_batch', delta: pendingDeltaRef.current })
        pendingDeltaRef.current = 0
      }
    }, TUG_BATCH_WINDOW_MS)
    return () => window.clearInterval(timer)
  }, [syncFrame.g, syncFrame.p, onSendWs])

  const triggerPowerHit = useCallback(() => {
    if (syncFrame.p !== 'running') return
    pendingDeltaRef.current += 1
    setLocalCombo((prev) => prev + 1)
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(12)
    }
  }, [syncFrame.p])

  const handleBarrageSend = () => {
    const text = barrageInput.trim()
    if (!text) return
    onSendWs({ type: 'send_barrage', content: text })
    setBarrageInput('')
  }

  return (
    <div
      style={{
        background: 'var(--bg-panel)',
        borderRadius: 16,
        padding: 18,
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* 常驻弹幕发送栏 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        <input
          style={{ flex: 1 }}
          maxLength={48}
          placeholder="发送星光弹幕上大屏..."
          value={barrageInput}
          onChange={(e) => setBarrageInput(e.target.value)}
        />
        <button
          type="button"
          onClick={handleBarrageSend}
          style={{ padding: '0 16px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          发送
        </button>
      </div>

      {syncFrame.g === 'idle' && (
        <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--text-muted)' }}>
          您已进入现场奖池（阵营：{camp === 'red' ? '红方战队' : '蓝方战队'}）。
          请留意大屏抽奖滚动与主持人互动口令！
        </div>
      )}

      {syncFrame.g === 'survivor_quiz' && (
        <div>
          <h3 style={{ marginBottom: 10 }}>
            一站到底淘汰赛 · 当前全场幸存 {syncFrame.sc} 人
          </h3>
          {syncFrame.p !== 'answering' ? (
            <p style={{ color: 'var(--text-muted)' }}>请看大屏题目，等待下一题抢答开启...</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {Array.from({ length: Math.max(2, syncFrame.oc) }).map((_, idx) => (
                <button
                  key={OPTION_LABELS[idx]}
                  type="button"
                  disabled={selectedQuizIdx !== null}
                  onClick={() => {
                    setSelectedQuizIdx(idx)
                    onSendWs({ type: 'quiz_answer', option_index: idx })
                  }}
                  style={{
                    padding: '22px 0',
                    fontSize: 22,
                    background:
                      selectedQuizIdx === idx ? 'var(--accent-gold)' : 'var(--bg-card)',
                    color: selectedQuizIdx === idx ? '#111827' : '#fff',
                  }}
                >
                  选项 {OPTION_LABELS[idx]}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {syncFrame.g === 'tug_of_war' && (
        <div
          onTouchStart={(e) => {
            touchStartXRef.current = e.touches[0]?.clientX ?? null
          }}
          onTouchMove={(e) => {
            const currentX = e.touches[0]?.clientX
            if (
              touchStartXRef.current !== null &&
              currentX !== undefined &&
              Math.abs(currentX - touchStartXRef.current) > 28
            ) {
              touchStartXRef.current = currentX
              triggerPowerHit()
            }
          }}
          style={{ textAlign: 'center' }}
        >
          <div style={{ marginBottom: 10, fontWeight: 700 }}>
            红蓝大拔河 · 红方 {syncFrame.r} vs 蓝方 {syncFrame.b}
          </div>
          <button
            type="button"
            disabled={syncFrame.p !== 'running'}
            onClick={triggerPowerHit}
            style={{
              width: '100%',
              height: 150,
              borderRadius: 20,
              fontSize: 24,
              background: camp === 'red' ? 'var(--accent-red)' : 'var(--accent-blue)',
              color: '#fff',
            }}
          >
            {syncFrame.p === 'running'
              ? `狂点或左右滑屏蓄力！(${localCombo})`
              : '等待主持人吹哨开赛'}
          </button>
        </div>
      )}

      {syncFrame.g === 'barrage_lucky_bag' && (
        <div style={{ textAlign: 'center' }}>
          <div style={{ marginBottom: 12 }}>
            天降福袋雨 · 剩余福袋：{syncFrame.lb} 个
          </div>
          <button
            type="button"
            disabled={syncFrame.p !== 'raining' || syncFrame.lb <= 0}
            onClick={() => onSendWs({ type: 'grab_bag' })}
            style={{
              width: '100%',
              height: 130,
              fontSize: 22,
              borderRadius: 18,
              background: 'linear-gradient(135deg, #ef4444, #f59e0b)',
              color: '#fff',
            }}
          >
            {syncFrame.p === 'raining' ? '点击抢拆幸运福袋！' : '发送祝福弹幕参与定格抽锦鲤'}
          </button>
          {bagNotice && (
            <div style={{ marginTop: 10, color: 'var(--accent-gold)', fontWeight: 700 }}>
              {bagNotice}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: 创建手机端主页面容器 `frontend/src/pages/mobile-page/index.tsx`**

```tsx
import { useCallback, useState } from 'react'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { useParticipantSession } from '../../hooks/use-participant-session'
import type { CompactMobileSyncFrame, ParticipantSelfTicket } from '../../types/domain'
import { JoinApplyForm } from './join-apply-form'
import { MobileGamePad } from './mobile-game-pad'
import { WinTicketModal } from './win-ticket-modal'

const INITIAL_SYNC_FRAME: CompactMobileSyncFrame = {
  t: 'sync',
  g: 'idle',
  p: 'idle',
  sc: 0,
  oc: 2,
  r: 0,
  b: 0,
  lb: 0,
}

/**
 * 局域网手机端 H5 顶层视图（与 Three.js 完全物理分包隔离）
 * @returns 手机端交互页面
 */
export default function MobilePage() {
  const { sessionState, loading, errorMsg, refreshMe, submitJoinApplication, appendTicket } =
    useParticipantSession()
  const [syncFrame, setSyncFrame] = useState<CompactMobileSyncFrame>(INITIAL_SYNC_FRAME)
  const [bagNotice, setBagNotice] = useState<string>('')

  const handleWsMessage = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.t === 'sync') {
        setSyncFrame(payload as unknown as CompactMobileSyncFrame)
      } else if (payload.type === 'personal_win' && payload.ticket) {
        appendTicket(payload.ticket as ParticipantSelfTicket)
      } else if (payload.type === 'review_result') {
        void refreshMe()
      } else if (payload.type === 'bag_result') {
        setBagNotice(payload.won ? '恭喜抢到幸运福袋！' : '手慢一步，继续加油！')
      }
    },
    [appendTicket, refreshMe],
  )

  const isJoined = Boolean(sessionState?.joined && sessionState.participant)
  const { connected, sendJson } = useLanWebSocket({
    channelPath: '/ws/participant',
    enabled: isJoined,
    onMessage: handleWsMessage,
  })

  if (loading) {
    return <div style={{ padding: 32, textAlign: 'center' }}>正在连接现场主机...</div>
  }

  if (!sessionState || !sessionState.joined || !sessionState.participant) {
    return (
      <JoinApplyForm
        sessionTitle={sessionState?.session_title || '现场互动抽奖'}
        allowJoin={sessionState?.allow_join ?? true}
        requirePin={sessionState?.require_pin ?? false}
        onSubmit={submitJoinApplication}
      />
    )
  }

  const person = sessionState.participant

  return (
    <div style={{ maxWidth: 460, margin: '0 auto', padding: 16 }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          background: 'var(--bg-panel)',
          borderRadius: 12,
          marginBottom: 14,
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>
            {person.display_name}{' '}
            <span style={{ color: 'var(--accent-gold)' }}>{person.lucky_number}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {person.group_name} · 抽奖权重 x{person.weight_bonus}
          </div>
        </div>
        <span
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 999,
            background: connected ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
            color: connected ? 'var(--accent-green)' : 'var(--accent-red)',
          }}
        >
          {connected ? '实时在线' : '重连中(资格已保留)'}
        </span>
      </header>

      {errorMsg && (
        <div style={{ color: 'var(--accent-red)', marginBottom: 12, fontSize: 13 }}>{errorMsg}</div>
      )}

      <WinTicketModal tickets={sessionState.tickets} />

      {person.review_status === 'pending' ? (
        <div
          style={{
            padding: 24,
            background: 'var(--bg-panel)',
            borderRadius: 14,
            textAlign: 'center',
          }}
        >
          您的入池申请已提交，正在等待主持人或店员审核确认，审核通过后将自动切入抽奖池。
        </div>
      ) : person.review_status === 'rejected' ? (
        <div
          style={{
            padding: 24,
            background: 'var(--bg-panel)',
            borderRadius: 14,
            textAlign: 'center',
            color: 'var(--accent-red)',
          }}
        >
          抱歉，您的入池申请未通过现场核验。
        </div>
      ) : (
        <MobileGamePad
          camp={person.camp}
          syncFrame={syncFrame}
          bagNotice={bagNotice}
          onSendWs={sendJson}
        />
      )}
    </div>
  )
}
```

- [ ] **Step 4: 提交手机端离线 H5 视图模块**

```bash
git add frontend/src/pages/mobile-page/
git commit -m "feat: implement <120KB offline mobile H5 join form, breathing ticket, and dual-mode gamepad"
```

---

### Task 9: 实现大屏投影端视图（Three.js 240 虚拟槽位星球、2D 大转盘、离线二维码与三大游戏舞台）

**Files:**
- Create: `frontend/src/pages/stage-page/qr-join-overlay.tsx`
- Create: `frontend/src/pages/stage-page/sphere-3d-canvas.tsx`
- Create: `frontend/src/pages/stage-page/lucky-wheel-canvas.tsx`
- Create: `frontend/src/pages/stage-page/stage-game-arena.tsx`
- Create: `frontend/src/pages/stage-page/index.tsx`

- [ ] **Step 1: 创建离线二维码与无外网 Wi-Fi 保持连接引导浮层 `qr-join-overlay.tsx`**

创建 `frontend/src/pages/stage-page/qr-join-overlay.tsx`：

```tsx
import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface QrJoinOverlayProps {
  joinUrl: string
  participantCount: number
  visible: boolean
}

/**
 * 本地纯离线生成入场二维码，并附带无外网局域网 Wi-Fi 保持连接防切 5G 流量引导提示
 * @param props 入池地址、当前人数与显隐开关
 * @returns 大屏右下角常驻或可折叠的扫码引导卡片
 */
export function QrJoinOverlay({ joinUrl, participantCount, visible }: QrJoinOverlayProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

  useEffect(() => {
    let active = true
    if (joinUrl) {
      QRCode.toDataURL(joinUrl, { width: 210, margin: 1 })
        .then((url) => {
          if (active) setQrDataUrl(url)
        })
        .catch(() => {
          if (active) setQrDataUrl('')
        })
    }
    return () => {
      active = false
    }
  }, [joinUrl])

  if (!visible) return null

  return (
    <aside
      style={{
        position: 'fixed',
        right: 28,
        bottom: 28,
        width: 260,
        background: 'rgba(21, 28, 51, 0.94)',
        border: '2px solid var(--accent-gold)',
        borderRadius: 18,
        padding: 16,
        textAlign: 'center',
        zIndex: 30,
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--accent-gold)', marginBottom: 8 }}>
        扫码加入奖池 ({participantCount} 人)
      </div>
      {qrDataUrl && (
        <img
          src={qrDataUrl}
          alt="局域网扫码入池二维码"
          style={{ width: 190, height: 190, borderRadius: 10, background: '#fff', padding: 6 }}
        />
      )}
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, wordBreak: 'break-all' }}>
        {joinUrl}
      </div>
      <div
        style={{
          marginTop: 10,
          padding: '6px 8px',
          background: 'rgba(245, 185, 66, 0.14)',
          borderRadius: 8,
          fontSize: 12,
          lineHeight: 1.45,
          color: '#fde68a',
        }}
      >
        连入现场 Wi-Fi 后若提示无法上网，请选择【保持连接 / 仍使用此网络】，并用系统相机或浏览器扫码
      </div>
    </aside>
  )
}
```

- [ ] **Step 2: 创建 240 虚拟槽位稳锁 60FPS 的 `sphere-3d-canvas.tsx` 与 `lucky-wheel-canvas.tsx`**

创建 `frontend/src/pages/stage-page/sphere-3d-canvas.tsx`：

```tsx
import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

const MAX_VISIBLE_SLOTS = 240

interface Sphere3dCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
}

/**
 * 绘制离线 Canvas 名牌贴图供 Three.js Sprite 实例使用
 * @param label 主名称
 * @param subLabel 编号或分组
 * @returns Three.js 纹理对象
 */
function buildBadgeTexture(label: string, subLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 112
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(30, 40, 70, 0.92)'
    ctx.strokeStyle = '#f5b942'
    ctx.lineWidth = 4
    ctx.strokeRect(4, 4, 248, 104)
    ctx.fillRect(6, 6, 244, 100)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 30px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(label.slice(0, 8), 128, 52)
    ctx.fillStyle = '#f5b942'
    ctx.font = '20px sans-serif'
    ctx.fillText(subLabel.slice(0, 12), 128, 86)
  }
  return new THREE.CanvasTexture(canvas)
}

/**
 * 千人级 3D 星球抽奖舞台：
 * 当入池人数超过 240 人时自动启用虚拟槽位采样，后台仍由服务端对全量 1000 人执行真随机抽取，确保核显本稳锁 60FPS
 * @param props 参与者脱敏列表与最新定格中奖列表
 * @returns 3D 星球与开奖特写层
 */
export function Sphere3dCanvas({ participants, spotlightWinners }: Sphere3dCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null)

  const visibleSlice = useMemo(() => {
    if (participants.length <= MAX_VISIBLE_SLOTS) {
      return participants
    }
    const step = participants.length / MAX_VISIBLE_SLOTS
    return Array.from({ length: MAX_VISIBLE_SLOTS }, (_, i) => participants[Math.floor(i * step)])
  }, [participants])

  useEffect(() => {
    const container = mountRef.current
    if (!container) return undefined

    const width = container.clientWidth || window.innerWidth
    const height = container.clientHeight || window.innerHeight
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 1000)
    camera.position.z = 420

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)

    const textures: THREE.CanvasTexture[] = []
    const materials: THREE.SpriteMaterial[] = []
    const count = Math.max(1, visibleSlice.length)
    const radius = 185

    for (let i = 0; i < count; i += 1) {
      const person = visibleSlice[i]
      const tex = person
        ? buildBadgeTexture(person.display_name, `${person.lucky_number} · ${person.group_name}`)
        : buildBadgeTexture('虚位以待', '扫码加入奖池')
      textures.push(tex)
      const mat = new THREE.SpriteMaterial({ map: tex })
      materials.push(mat)
      const sprite = new THREE.Sprite(mat)

      // NOTE: 斐波那契球面均匀分布算法
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i
      sprite.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
      )
      sprite.scale.set(44, 20, 1)
      group.add(sprite)
    }

    let frameId = 0
    const animate = () => {
      frameId = window.requestAnimationFrame(animate)
      group.rotation.y += spotlightWinners.length > 0 ? 0.002 : 0.012
      group.rotation.x = Math.sin(Date.now() * 0.0005) * 0.12
      renderer.render(scene, camera)
    }
    animate()

    const handleResize = () => {
      if (!container) return
      const w = container.clientWidth || window.innerWidth
      const h = container.clientHeight || window.innerHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.cancelAnimationFrame(frameId)
      window.removeEventListener('resize', handleResize)
      textures.forEach((t) => t.dispose())
      materials.forEach((m) => m.dispose())
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [visibleSlice, spotlightWinners.length])

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 96px)' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      {spotlightWinners.length > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(11, 16, 32, 0.72)',
            padding: 32,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 20,
              justifyContent: 'center',
              maxWidth: 1100,
            }}
          >
            {spotlightWinners.map((win) => (
              <div
                key={win.win_record_id}
                className="breathing-badge"
                style={{
                  minWidth: 260,
                  padding: '24px 30px',
                  borderRadius: 20,
                  background: 'linear-gradient(145deg, #422006, #1e2846)',
                  border: '3px solid var(--accent-gold)',
                  textAlign: 'center',
                }}
              >
                <div style={{ color: 'var(--accent-gold)', fontSize: 18, fontWeight: 700 }}>
                  {win.prize_name} · {win.reward_desc}
                </div>
                <div style={{ fontSize: 38, fontWeight: 900, margin: '10px 0' }}>
                  {win.display_name}
                </div>
                <div style={{ fontSize: 16, color: 'var(--text-muted)' }}>
                  {win.lucky_number} | {win.group_name} {win.masked_identifier}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
```

创建 `frontend/src/pages/stage-page/lucky-wheel-canvas.tsx`：

```tsx
import { useEffect, useRef } from 'react'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

interface LuckyWheelCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
}

const SLICE_COLORS = ['#b91c1c', '#d97706', '#1d4ed8', '#047857', '#7c3aed', '#be185d']

/**
 * 门店与单项奖互动使用的高性能 2D Canvas 幸运大转盘视图
 * @param props 候选池与最新中奖定格结果
 * @returns 2D 大转盘画布
 */
export function LuckyWheelCanvas({ participants, spotlightWinners }: LuckyWheelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const slices = participants.slice(0, 12)
    const total = Math.max(6, slices.length)
    const radius = 210
    const cx = 240
    const cy = 240
    ctx.clearRect(0, 0, 480, 480)

    for (let i = 0; i < total; i += 1) {
      const startAngle = (i * 2 * Math.PI) / total
      const endAngle = ((i + 1) * 2 * Math.PI) / total
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.arc(cx, cy, radius, startAngle, endAngle)
      ctx.closePath()
      ctx.fillStyle = SLICE_COLORS[i % SLICE_COLORS.length]
      ctx.fill()
      ctx.strokeStyle = '#f5b942'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(startAngle + Math.PI / total)
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 16px sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(slices[i]?.display_name || `幸运席位 ${i + 1}`, radius - 20, 6)
      ctx.restore()
    }
  }, [participants])

  const latestWinner = spotlightWinners[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 32 }}>
      <canvas ref={canvasRef} width={480} height={480} />
      {latestWinner && (
        <div
          style={{
            marginTop: 20,
            padding: '16px 36px',
            borderRadius: 16,
            background: 'var(--bg-panel)',
            border: '2px solid var(--accent-gold)',
            fontSize: 26,
            fontWeight: 800,
          }}
        >
          幸运得主：{latestWinner.display_name}（{latestWinner.lucky_number} · {latestWinner.prize_name}）
        </div>
      )}
    </div>
  )
}
```

- [ ] **Step 3: 创建三大互动游戏舞台组件 `stage-game-arena.tsx` 与大屏主容器 `stage-page/index.tsx`**

创建 `frontend/src/pages/stage-page/stage-game-arena.tsx`：

```tsx
import type { StageGameState } from '../../types/domain'

interface StageGameArenaProps {
  game: StageGameState
}

const OPTION_CODES = ['A', 'B', 'C', 'D']

/**
 * 大屏三大千人互动游戏竞技舞台视图（一站到底 / 红蓝大拔河 / 星光弹幕墙与福袋雨）
 * @param props 经 rAF 节流合并后的游戏舞台状态
 * @returns 对应游戏的舞台视觉组件
 */
export function StageGameArena({ game }: StageGameArenaProps) {
  if (game.active_game === 'survivor_quiz') {
    return (
      <div style={{ maxWidth: 1000, margin: '36px auto', padding: 28 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 24,
          }}
        >
          <h2 style={{ fontSize: 34, color: 'var(--accent-gold)' }}>一站到底 · 千人极限淘汰赛</h2>
          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              background: 'var(--bg-card)',
              padding: '10px 24px',
              borderRadius: 14,
              border: '2px solid var(--accent-gold)',
            }}
          >
            当前幸存：{game.survivor_count} 人
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-panel)',
            padding: 32,
            borderRadius: 20,
            fontSize: 30,
            fontWeight: 700,
            marginBottom: 24,
          }}
        >
          {game.question_prompt || '请全场手机准备，等待主持人推送题目...'}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          {game.question_options.map((opt, idx) => {
            const isCorrect = game.revealed_answer_index === idx
            const voteCount = game.option_counts[idx] ?? 0
            return (
              <div
                key={`${OPTION_CODES[idx]}-${opt}`}
                style={{
                  padding: 24,
                  borderRadius: 16,
                  fontSize: 24,
                  background: isCorrect ? 'rgba(16, 185, 129, 0.28)' : 'var(--bg-card)',
                  border: isCorrect ? '3px solid var(--accent-green)' : '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  {OPTION_CODES[idx]}. {opt}
                </span>
                <span style={{ color: 'var(--accent-gold)' }}>{voteCount} 票</span>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (game.active_game === 'tug_of_war') {
    const total = Math.max(1, game.red_score + game.blue_score)
    const redPercent =
      game.red_score === 0 && game.blue_score === 0 ? 50 : Math.round((game.red_score / total) * 100)

    return (
      <div style={{ maxWidth: 1120, margin: '36px auto', padding: 24 }}>
        <h2 style={{ textAlign: 'center', fontSize: 36, marginBottom: 24, color: 'var(--accent-gold)' }}>
          红蓝阵营大拔河 · 获胜阵营全员抽奖权重翻倍！
        </h2>

        <div
          style={{
            height: 54,
            borderRadius: 27,
            overflow: 'hidden',
            display: 'flex',
            border: '3px solid #fff',
            marginBottom: 32,
          }}
        >
          <div
            style={{
              width: `${redPercent}%`,
              background: 'var(--accent-red)',
              display: 'flex',
              alignItems: 'center',
              paddingLeft: 20,
              fontSize: 24,
              fontWeight: 900,
              transition: 'width 0.12s linear',
            }}
          >
            红方 {game.red_score}
          </div>
          <div
            style={{
              width: `${100 - redPercent}%`,
              background: 'var(--accent-blue)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              paddingRight: 20,
              fontSize: 24,
              fontWeight: 900,
              transition: 'width 0.12s linear',
            }}
          >
            {game.blue_score} 蓝方
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28 }}>
          <div style={{ background: 'var(--bg-panel)', padding: 20, borderRadius: 16 }}>
            <h3 style={{ color: 'var(--accent-red)', marginBottom: 12 }}>红方出力猛将榜 Top 5</h3>
            {game.red_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 20 }}
              >
                <span>
                  #{index + 1} {item.display_name} ({item.group_name})
                </span>
                <strong>{item.score}</strong>
              </div>
            ))}
          </div>

          <div style={{ background: 'var(--bg-panel)', padding: 20, borderRadius: 16 }}>
            <h3 style={{ color: 'var(--accent-blue)', marginBottom: 12 }}>蓝方出力猛将榜 Top 5</h3>
            {game.blue_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 20 }}
              >
                <span>
                  #{index + 1} {item.display_name} ({item.group_name})
                </span>
                <strong>{item.score}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1080, margin: '32px auto', padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
        <h2 style={{ fontSize: 34, color: 'var(--accent-gold)' }}>星光弹幕墙 & 天降福袋雨</h2>
        <div style={{ fontSize: 26, fontWeight: 800 }}>剩余福袋：{game.remaining_lucky_bags} 个</div>
      </div>

      {game.frozen_winner && (
        <div
          className="breathing-badge"
          style={{
            padding: 28,
            marginBottom: 24,
            borderRadius: 18,
            background: 'linear-gradient(135deg, #422006, #1e2846)',
            border: '3px solid var(--accent-gold)',
            textAlign: 'center',
          }}
        >
          <div style={{ color: 'var(--accent-gold)', fontSize: 18 }}>定格弹幕锦鲤得主</div>
          <div style={{ fontSize: 36, fontWeight: 900, margin: '8px 0' }}>
            {game.frozen_winner.display_name}
          </div>
          <div style={{ fontSize: 24 }}>“{game.frozen_winner.content}”</div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {game.recent_barrages.map((item) => (
          <div
            key={item.barrage_id}
            style={{
              padding: '12px 20px',
              borderRadius: 999,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              fontSize: 20,
            }}
          >
            <strong style={{ color: 'var(--accent-gold)' }}>{item.display_name}：</strong>
            <span>{item.content}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
```

创建 `frontend/src/pages/stage-page/index.tsx`：

```tsx
import { useCallback, useEffect, useState } from 'react'
import { useGameThrottleRender } from '../../hooks/use-game-throttle-render'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { requestJson } from '../../services/api-client'
import type {
  BarrageItem,
  ParticipantPublic,
  PrizeTierItem,
  StageGameState,
  VisualTheme,
  WinnerPublic,
} from '../../types/domain'
import { LuckyWheelCanvas } from './lucky-wheel-canvas'
import { QrJoinOverlay } from './qr-join-overlay'
import { Sphere3dCanvas } from './sphere-3d-canvas'
import { StageGameArena } from './stage-game-arena'

const EMPTY_GAME: StageGameState = {
  active_game: 'idle',
  phase: 'idle',
  survivor_count: 0,
  question_prompt: '',
  question_options: [],
  survivor_ids: [],
  red_score: 0,
  blue_score: 0,
  red_top5: [],
  blue_top5: [],
  recent_barrages: [],
  remaining_lucky_bags: 0,
  option_counts: {},
}

interface StageInitResponse {
  title: string
  allow_join: boolean
  join_url: string
  participants: ParticipantPublic[]
  prizes: PrizeTierItem[]
  recent_winners: WinnerPublic[]
  game: StageGameState
}

/**
 * 扩展屏 HDMI / LED 巨幕投影主页面（仅在此路由按需加载 Three.js 引擎）
 * @returns 大屏完整视图
 */
export default function StagePage() {
  const [title, setTitle] = useState<string>('盛典现场互动大屏')
  const [joinUrl, setJoinUrl] = useState<string>('')
  const [allowJoin, setAllowJoin] = useState<boolean>(true)
  const [participants, setParticipants] = useState<ParticipantPublic[]>([])
  const [visualTheme, setVisualTheme] = useState<VisualTheme>('sphere_3d')
  const [spotlightWinners, setSpotlightWinners] = useState<WinnerPublic[]>([])
  const { renderedState: gameState, scheduleUpdate: scheduleGameUpdate } =
    useGameThrottleRender<StageGameState>(EMPTY_GAME)

  const fetchStageInit = useCallback(async () => {
    const data = await requestJson<StageInitResponse>('/api/v1/stage/init')
    setTitle(data.title)
    setJoinUrl(data.join_url)
    setAllowJoin(data.allow_join)
    setParticipants(data.participants)
    if (data.prizes[0]) {
      setVisualTheme(data.prizes[0].visual_theme)
    }
    scheduleGameUpdate(data.game)
  }, [scheduleGameUpdate])

  useEffect(() => {
    void fetchStageInit()
  }, [fetchStageInit])

  const handleStageWs = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.type === 'game_state' && payload.state) {
        setSpotlightWinners([])
        scheduleGameUpdate(payload.state as StageGameState)
      } else if (payload.type === 'raffle_winners' && Array.isArray(payload.winners)) {
        setSpotlightWinners(payload.winners as WinnerPublic[])
      } else if (payload.type === 'participant_joined' && payload.participant) {
        const incoming = payload.participant as ParticipantPublic
        setParticipants((prev) =>
          prev.some((item) => item.id === incoming.id) ? prev : [...prev, incoming],
        )
      } else if (payload.type === 'roster_refreshed' || payload.type === 'session_updated') {
        void fetchStageInit()
      } else if (payload.type === 'new_barrage' && payload.barrage) {
        const item = payload.barrage as BarrageItem
        scheduleGameUpdate({
          ...gameState,
          recent_barrages: [...gameState.recent_barrages.slice(-14), item],
        })
      }
    },
    [fetchStageInit, gameState, scheduleGameUpdate],
  )

  useLanWebSocket({ channelPath: '/ws/stage', onMessage: handleStageWs })

  return (
    <div style={{ minHeight: '100vh', overflow: 'hidden', position: 'relative' }}>
      <header
        style={{
          height: 84,
          padding: '0 36px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(11, 16, 32, 0.85)',
        }}
      >
        <h1 style={{ fontSize: 30, color: 'var(--accent-gold)' }}>{title}</h1>
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            type="button"
            onClick={() => setSpotlightWinners([])}
            style={{ padding: '8px 14px', background: 'var(--bg-card)', color: '#fff' }}
          >
            收起开奖特写
          </button>
          <button
            type="button"
            onClick={() =>
              setVisualTheme((prev) => (prev === 'sphere_3d' ? 'lucky_wheel' : 'sphere_3d'))
            }
            style={{ padding: '8px 14px', background: 'var(--bg-card)', color: '#fff' }}
          >
            切换 3D星球 / 大转盘
          </button>
        </div>
      </header>

      {gameState.active_game !== 'idle' ? (
        <StageGameArena game={gameState} />
      ) : visualTheme === 'lucky_wheel' ? (
        <LuckyWheelCanvas participants={participants} spotlightWinners={spotlightWinners} />
      ) : (
        <Sphere3dCanvas participants={participants} spotlightWinners={spotlightWinners} />
      )}

      <QrJoinOverlay
        joinUrl={joinUrl}
        participantCount={participants.length}
        visible={allowJoin}
      />
    </div>
  )
}
```

- [ ] **Step 4: 提交大屏投影端模块**

```bash
git add frontend/src/pages/stage-page/
git commit -m "feat: add stage 240-slot 3D sphere, 2D lucky wheel, offline QR overlay, and game arena"
```

---

### Task 10: 实现导播控制台视图（网卡切换预警、千人虚拟滚动审核列表、开奖核销与导播台）及路由分包测试

**Files:**
- Create: `frontend/src/pages/console-page/network-health-banner.tsx`
- Create: `frontend/src/pages/console-page/roster-manager-panel.tsx`
- Create: `frontend/src/pages/console-page/raffle-control-panel.tsx`
- Create: `frontend/src/pages/console-page/game-director-panel.tsx`
- Create: `frontend/src/pages/console-page/index.tsx`
- Create: `frontend/src/main.tsx`
- Modify: `frontend/src/test/bundle-and-hooks.test.ts`

- [ ] **Step 1: 创建网卡健康预警横幅 `network-health-banner.tsx` 与千人定高虚拟滚动名单面板 `roster-manager-panel.tsx`**

创建 `frontend/src/pages/console-page/network-health-banner.tsx`：

```tsx
import type { NetworkHealthReport } from '../../types/domain'

interface NetworkHealthBannerProps {
  network: NetworkHealthReport
  onlineCount: number
  onSelectIp: (ip: string) => Promise<void>
  onLaunchStage: () => Promise<void>
}

/**
 * 导播台顶部局域网多网卡切换器与 /22 子网掩码预警横幅
 * @param props 网卡体检报告与副屏投放动作
 * @returns 顶部组网状态栏
 */
export function NetworkHealthBanner({
  network,
  onlineCount,
  onSelectIp,
  onLaunchStage,
}: NetworkHealthBannerProps) {
  return (
    <section
      style={{
        background: 'var(--bg-panel)',
        padding: 16,
        borderRadius: 12,
        marginBottom: 16,
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong>局域网扫码网卡：</strong>
          <select value={network.selected_ip} onChange={(e) => void onSelectIp(e.target.value)}>
            {network.interfaces.map((iface) => (
              <option key={`${iface.name}-${iface.ip}`} value={iface.ip}>
                [{iface.is_wireless ? '无线Wi-Fi' : '有线千兆'}] {iface.name} - {iface.ip}/
                {iface.cidr_prefix} (可容纳 {iface.usable_hosts} 台)
              </option>
            ))}
          </select>
          <span style={{ fontSize: 13, color: 'var(--accent-green)' }}>
            实时 WebSocket 在线：{onlineCount} 人
          </span>
        </div>

        <button
          type="button"
          onClick={() => void onLaunchStage()}
          style={{
            padding: '10px 18px',
            background: 'var(--accent-gold)',
            color: '#111827',
          }}
        >
          一键投放无边框大屏至扩展屏
        </button>
      </div>

      {network.warnings.length > 0 && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid var(--accent-red)',
            color: '#fecaca',
            fontSize: 13,
          }}
        >
          {network.warnings.map((warn) => (
            <div key={warn}>组网预警：{warn}</div>
          ))}
        </div>
      )}
    </section>
  )
}
```

创建 `frontend/src/pages/console-page/roster-manager-panel.tsx`：

```tsx
import { ChangeEvent, useMemo, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { JoinMode, ParticipantAdmin, ScenePreset, SessionConfig } from '../../types/domain'

const ROW_HEIGHT = 42
const VIEWPORT_HEIGHT = 336

interface RosterManagerPanelProps {
  session: SessionConfig
  roster: ParticipantAdmin[]
  onRefresh: () => Promise<void>
}

/**
 * 导播名单池管理与审核面板（内置定高虚拟滚动视窗，1000+ 人列表渲染稳保 60FPS）
 * @param props 场次设置、完整名单与刷新回调
 * @returns 名单与审核管理卡片
 */
export function RosterManagerPanel({ session, roster, onRefresh }: RosterManagerPanelProps) {
  const [title, setTitle] = useState<string>(session.title)
  const [scenePreset, setScenePreset] = useState<ScenePreset>(session.scene_preset)
  const [joinMode, setJoinMode] = useState<JoinMode>(session.join_mode)
  const [entryPin, setEntryPin] = useState<string>(session.entry_pin_preview || '')
  const [capacity, setCapacity] = useState<number>(session.expected_capacity)
  const [allowJoin, setAllowJoin] = useState<boolean>(session.allow_join)
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [onlyPending, setOnlyPending] = useState<boolean>(false)

  const filteredList = useMemo(() => {
    return onlyPending ? roster.filter((p) => p.review_status === 'pending') : roster
  }, [onlyPending, roster])

  const pendingIds = useMemo(
    () => roster.filter((p) => p.review_status === 'pending').map((p) => p.id),
    [roster],
  )

  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 2)
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 4
  const visibleItems = filteredList.slice(startIdx, startIdx + visibleCount)

  const handleSaveSession = async () => {
    await requestJson('/api/v1/admin/session', {
      method: 'PUT',
      body: JSON.stringify({
        title,
        scene_preset: scenePreset,
        join_mode: joinMode,
        entry_pin: entryPin.trim() || null,
        expected_capacity: capacity,
        allow_join: allowJoin,
        preferred_ip: session.preferred_ip,
      }),
    })
    await onRefresh()
  }

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    await requestJson('/api/v1/admin/roster/import-excel', { method: 'POST', body: form })
    e.target.value = ''
    await onRefresh()
  }

  const handleBatchReview = async (ids: number[], approve: boolean) => {
    if (ids.length === 0) return
    await requestJson('/api/v1/admin/roster/review', {
      method: 'POST',
      body: JSON.stringify({ participant_ids: ids, approve }),
    })
    await onRefresh()
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12 }}>
      <h3 style={{ marginBottom: 12 }}>1. 场次与双名单池管理（总计 {roster.length} 人）</h3>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="活动主标题" />
        <select
          value={scenePreset}
          onChange={(e) => setScenePreset(e.target.value as ScenePreset)}
        >
          <option value="annual_party">公司年会预设</option>
          <option value="campus_event">学校晚会/课堂预设</option>
          <option value="store_promo">门店促销核销预设</option>
        </select>
        <select value={joinMode} onChange={(e) => setJoinMode(e.target.value as JoinMode)}>
          <option value="open">免审直接入池</option>
          <option value="whitelist_or_apply">白名单免审 + 现场申请待审</option>
          <option value="manual_review">全员人工审核入池</option>
        </select>
        <input
          value={entryPin}
          maxLength={4}
          onChange={(e) => setEntryPin(e.target.value)}
          placeholder="可选4位数字PIN码(留空不限)"
        />
        <input
          type="number"
          value={capacity}
          onChange={(e) => setCapacity(Number(e.target.value) || 200)}
          placeholder="预计会场人数(>=500触发/22检测)"
        />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={allowJoin}
            onChange={(e) => setAllowJoin(e.target.checked)}
          />
          开启手机扫码入池通道
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => void handleSaveSession()}
          style={{ padding: '8px 14px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          保存场次配置
        </button>
        <label
          style={{
            padding: '8px 14px',
            background: 'var(--bg-card)',
            borderRadius: 8,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          导入 Excel/CSV 白名单
          <input
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => void handleFileUpload(e)}
            style={{ display: 'none' }}
          />
        </label>
        {pendingIds.length > 0 && (
          <button
            type="button"
            onClick={() => void handleBatchReview(pendingIds, true)}
            style={{ padding: '8px 14px', background: 'var(--accent-green)', color: '#fff' }}
          >
            一键通过全部待审 ({pendingIds.length})
          </button>
        )}
        <button
          type="button"
          onClick={() => setOnlyPending((prev) => !prev)}
          style={{ padding: '8px 12px', background: 'var(--bg-card)', color: '#fff' }}
        >
          {onlyPending ? '显示全部名单' : `仅看待审(${pendingIds.length})`}
        </button>
      </div>

      {/* 定高虚拟滚动容器 */}
      <div
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{
          height: VIEWPORT_HEIGHT,
          overflowY: 'auto',
          border: '1px solid var(--border-subtle)',
          borderRadius: 8,
          position: 'relative',
        }}
      >
        <div style={{ height: filteredList.length * ROW_HEIGHT, position: 'relative' }}>
          {visibleItems.map((person, offset) => {
            const index = startIdx + offset
            return (
              <div
                key={person.id}
                style={{
                  position: 'absolute',
                  top: index * ROW_HEIGHT,
                  left: 0,
                  right: 0,
                  height: ROW_HEIGHT,
                  padding: '0 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: 13,
                }}
              >
                <span>
                  {person.lucky_number} · <strong>{person.display_name}</strong> ({person.group_name})
                  [{person.camp === 'red' ? '红' : '蓝'} x{person.weight_bonus}]
                </span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span>{person.review_status}</span>
                  {person.review_status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchReview([person.id], true)}
                        style={{
                          padding: '3px 8px',
                          background: 'var(--accent-green)',
                          color: '#fff',
                        }}
                      >
                        通过
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchReview([person.id], false)}
                        style={{
                          padding: '3px 8px',
                          background: 'var(--accent-red)',
                          color: '#fff',
                        }}
                      >
                        驳回
                      </button>
                    </>
                  )}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 2: 创建抽奖与快照恢复控制面板 `raffle-control-panel.tsx` 及互动游戏导播面板 `game-director-panel.tsx`**

创建 `frontend/src/pages/console-page/raffle-control-panel.tsx`：

```tsx
import { useState } from 'react'
import { useRaffleController } from '../../hooks/use-raffle-controller'
import { requestJson } from '../../services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '../../types/domain'

interface RaffleControlPanelProps {
  prizes: PrizeTierItem[]
  winners: WinnerAdmin[]
  survivorIds: number[]
  snapshots: string[]
  onRefresh: () => Promise<void>
}

/**
 * 导播抽奖引擎控制、缺席作废即刻补抽、门店 6 位核销码验证与断电快照恢复面板
 * @param props 奖项进度、中奖记录、幸存者候选与快照列表
 * @returns 抽奖控场卡片
 */
export function RaffleControlPanel({
  prizes,
  winners,
  survivorIds,
  snapshots,
  onRefresh,
}: RaffleControlPanelProps) {
  const { drawing, createPrize, executeDraw, forfeitAndRedraw, redeemTicketCode } =
    useRaffleController(onRefresh)
  const [prizeName, setPrizeName] = useState<string>('一等奖')
  const [rewardDesc, setRewardDesc] = useState<string>('惊喜大奖')
  const [quota, setQuota] = useState<number>(3)
  const [theme, setTheme] = useState<VisualTheme>('sphere_3d')
  const [requireOnline, setRequireOnline] = useState<boolean>(false)
  const [onlySurvivors, setOnlySurvivors] = useState<boolean>(false)
  const [redeemInput, setRedeemInput] = useState<string>('')
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>(snapshots[0] || '')
  const [statusNotice, setStatusNotice] = useState<string>('')

  const handleAddPrize = async () => {
    if (!prizeName.trim()) return
    await createPrize({
      name: prizeName.trim(),
      reward_desc: rewardDesc.trim(),
      total_quota: quota,
      batch_size: 1,
      allow_repeat_win: false,
      visual_theme: theme,
    })
  }

  const handleDraw = async (prizeId: number) => {
    setStatusNotice('')
    try {
      await executeDraw({
        prize_tier_id: prizeId,
        require_currently_online: requireOnline,
        candidate_participant_ids: onlySurvivors && survivorIds.length > 0 ? survivorIds : undefined,
      })
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '开奖失败')
    }
  }

  const handleRedeem = async () => {
    if (!redeemInput.trim()) return
    try {
      const res = await redeemTicketCode(redeemInput.trim())
      setStatusNotice(`核销成功：${res.display_name} (${res.prize_name})`)
      setRedeemInput('')
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '核销失败')
    }
  }

  const handleRestoreSnapshot = async () => {
    const snap = selectedSnapshot || snapshots[0]
    if (!snap) return
    await requestJson('/api/v1/admin/snapshots/restore', {
      method: 'POST',
      body: JSON.stringify({ snapshot_name: snap }),
    })
    setStatusNotice(`已恢复至快照：${snap}`)
    await onRefresh()
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12 }}>
      <h3 style={{ marginBottom: 12 }}>2. 奖项开奖、缺席补抽与防伪核销</h3>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 80px 110px auto', gap: 8, marginBottom: 12 }}>
        <input value={prizeName} onChange={(e) => setPrizeName(e.target.value)} placeholder="奖项名" />
        <input value={rewardDesc} onChange={(e) => setRewardDesc(e.target.value)} placeholder="奖品描述" />
        <input
          type="number"
          min={1}
          value={quota}
          onChange={(e) => setQuota(Number(e.target.value) || 1)}
        />
        <select value={theme} onChange={(e) => setTheme(e.target.value as VisualTheme)}>
          <option value="sphere_3d">3D星球</option>
          <option value="lucky_wheel">大转盘</option>
        </select>
        <button
          type="button"
          onClick={() => void handleAddPrize()}
          style={{ padding: '0 14px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          新增
        </button>
      </div>

      <div style={{ display: 'flex', gap: 16, fontSize: 13, marginBottom: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={requireOnline}
            onChange={(e) => setRequireOnline(e.target.checked)}
          />
          仅抽当前实时在线手机（默认关闭以保护锁屏观众）
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={onlySurvivors}
            onChange={(e) => setOnlySurvivors(e.target.checked)}
          />
          仅从一站到底幸存者 ({survivorIds.length} 人) 中抽取
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {prizes.map((tier) => (
          <div
            key={tier.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 12px',
              background: 'var(--bg-card)',
              borderRadius: 8,
            }}
          >
            <span>
              <strong>{tier.name}</strong> ({tier.reward_desc}) · 进度 {tier.drawn_count}/
              {tier.total_quota}
            </span>
            <button
              type="button"
              disabled={drawing || tier.drawn_count >= tier.total_quota}
              onClick={() => void handleDraw(tier.id)}
              style={{
                padding: '6px 14px',
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              立即开奖
            </button>
          </div>
        ))}
      </div>

      {/* 门店 6 位核销码与快照秒级恢复 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          value={redeemInput}
          maxLength={6}
          onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
          placeholder="输入6位核销码验证"
          style={{ width: 170 }}
        />
        <button
          type="button"
          onClick={() => void handleRedeem()}
          style={{ padding: '8px 12px', background: 'var(--accent-green)', color: '#fff' }}
        >
          核销领奖
        </button>

        <select
          value={selectedSnapshot}
          onChange={(e) => setSelectedSnapshot(e.target.value)}
          style={{ flex: 1 }}
        >
          {snapshots.map((snap) => (
            <option key={snap} value={snap}>
              {snap}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => void handleRestoreSnapshot()}
          style={{ padding: '8px 12px', background: 'var(--bg-card)', color: '#fff' }}
        >
          恢复快照
        </button>
      </div>

      {statusNotice && (
        <div style={{ fontSize: 13, color: 'var(--accent-gold)', marginBottom: 10 }}>
          {statusNotice}
        </div>
      )}

      <div style={{ maxHeight: 180, overflowY: 'auto', fontSize: 13 }}>
        {winners.map((win) => (
          <div
            key={win.win_record_id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 0',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <span>
              [{win.prize_name}] <strong>{win.display_name}</strong> ({win.lucky_number}) · 核销码{' '}
              <code>{win.redemption_code}</code> · {win.status}
            </span>
            {win.status === 'valid' && (
              <button
                type="button"
                onClick={() => void forfeitAndRedraw(win.win_record_id, requireOnline)}
                style={{ padding: '3px 8px', background: 'var(--accent-red)', color: '#fff' }}
              >
                缺席作废并补抽1人
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
```

创建 `frontend/src/pages/console-page/game-director-panel.tsx`：

```tsx
import { useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { StageGameState } from '../../types/domain'

interface GameDirectorPanelProps {
  game: StageGameState
  onRefresh: () => Promise<void>
}

/**
 * 三大王牌千人互动游戏导播控场面板
 * @param props 当前游戏状态与刷新回调
 * @returns 游戏导播卡片
 */
export function GameDirectorPanel({ game, onRefresh }: GameDirectorPanelProps) {
  const [questionPrompt, setQuestionPrompt] = useState<string>('公司成立于哪一年？')
  const [optionsText, setOptionsText] = useState<string>('2018年,2020年,2022年,2024年')
  const [correctIndex, setCorrectIndex] = useState<number>(1)
  const [bagQuota, setBagQuota] = useState<number>(20)

  const sendCommand = async (body: Record<string, unknown>) => {
    await requestJson('/api/v1/admin/game/command', {
      method: 'POST',
      body: JSON.stringify(body),
    })
    await onRefresh()
  }

  const handlePushQuiz = async () => {
    const opts = optionsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)
    if (opts.length < 2) return
    await sendCommand({
      action: 'quiz_push_question',
      question: {
        prompt: questionPrompt,
        options: opts,
        correct_index: Math.min(correctIndex, opts.length - 1),
        time_limit_sec: 8,
      },
    })
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3>
          3. 现场游戏导播切场（当前：{game.active_game} / {game.phase}）
        </h3>
        <button
          type="button"
          onClick={() => void sendCommand({ action: 'reset_to_idle' })}
          style={{ padding: '6px 14px', background: 'var(--bg-card)', color: '#fff' }}
        >
          切回 3D 星球抽奖主舞台
        </button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
        {/* 游戏1：一站到底 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            一站到底淘汰赛 (幸存 {game.survivor_count})
          </h4>
          <input
            style={{ width: '100%', marginBottom: 8 }}
            value={questionPrompt}
            onChange={(e) => setQuestionPrompt(e.target.value)}
            placeholder="题目内容"
          />
          <input
            style={{ width: '100%', marginBottom: 8 }}
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder="逗号分隔2~4个选项"
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              value={correctIndex}
              onChange={(e) => setCorrectIndex(Number(e.target.value))}
            >
              <option value={0}>答案 A</option>
              <option value={1}>答案 B</option>
              <option value={2}>答案 C</option>
              <option value={3}>答案 D</option>
            </select>
            <button
              type="button"
              onClick={() => void handlePushQuiz()}
              style={{ flex: 1, padding: '8px 0', background: 'var(--accent-blue)', color: '#fff' }}
            >
              推送题目
            </button>
            <button
              type="button"
              onClick={() => void sendCommand({ action: 'quiz_reveal_answer' })}
              style={{
                flex: 1,
                padding: '8px 0',
                background: 'var(--accent-green)',
                color: '#fff',
              }}
            >
              揭晓并淘汰
            </button>
          </div>
        </div>

        {/* 游戏2：红蓝大拔河 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            红蓝阵营大拔河 ({game.red_score} : {game.blue_score})
          </h4>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            全场手机左右滑屏或连击蓄力（200ms 削峰上报），结算后胜方全员自动获得双倍抽奖权重。
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => void sendCommand({ action: 'tug_start', duration_sec: 30 })}
              style={{ flex: 1, padding: '10px 0', background: 'var(--accent-red)', color: '#fff' }}
            >
              开始拔河冲刺
            </button>
            <button
              type="button"
              onClick={() =>
                void sendCommand({ action: 'tug_finish', double_winner_camp_weight: true })
              }
              style={{
                flex: 1,
                padding: '10px 0',
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              吹哨结算加权
            </button>
          </div>
        </div>

        {/* 游戏3：星光弹幕墙与福袋雨 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            星光弹幕墙 & 天降福袋雨
          </h4>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              type="number"
              min={1}
              value={bagQuota}
              onChange={(e) => setBagQuota(Number(e.target.value) || 10)}
              style={{ width: 90 }}
            />
            <button
              type="button"
              onClick={() =>
                void sendCommand({ action: 'lucky_bag_start', bag_reward_quota: bagQuota })
              }
              style={{ flex: 1, padding: '8px 0', background: 'var(--accent-red)', color: '#fff' }}
            >
              撒福袋雨
            </button>
          </div>
          <button
            type="button"
            onClick={() => void sendCommand({ action: 'freeze_barrage_draw' })}
            style={{
              width: '100%',
              padding: '10px 0',
              background: 'var(--accent-gold)',
              color: '#111827',
            }}
          >
            立即定格弹幕抽锦鲤
          </button>
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: 创建导播主页面 `console-page/index.tsx` 与路由懒加载入口 `main.tsx`**

创建 `frontend/src/pages/console-page/index.tsx`：

```tsx
import { useCallback, useEffect, useState } from 'react'
import { useDualScreen } from '../../hooks/use-dual-screen'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { requestJson } from '../../services/api-client'
import type { AdminDashboardPayload } from '../../types/domain'
import { GameDirectorPanel } from './game-director-panel'
import { NetworkHealthBanner } from './network-health-banner'
import { RaffleControlPanel } from './raffle-control-panel'
import { RosterManagerPanel } from './roster-manager-panel'

/**
 * 主屏幕导播控制台顶层页面（通过本机回环 + HttpOnly Cookie 安全鉴权）
 * @returns 导播控制台视图
 */
export default function ConsolePage() {
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null)
  const [needsAuth, setNeedsAuth] = useState<boolean>(false)
  const [devBootstrapToken, setDevBootstrapToken] = useState<string>('')
  const [authError, setAuthError] = useState<string>('')
  const { launchStageScreen } = useDualScreen()

  const loadDashboard = useCallback(async () => {
    try {
      const data = await requestJson<AdminDashboardPayload>('/api/v1/admin/dashboard')
      setDashboard(data)
      setNeedsAuth(false)
    } catch {
      setNeedsAuth(true)
    }
  }, [])

  useEffect(() => {
    const autoBootstrap = async () => {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/core')
          const token = await invoke<string>('get_bootstrap_token')
          await requestJson('/api/v1/admin/bootstrap-cookie', {
            method: 'POST',
            headers: { 'X-Bootstrap-Token': token },
          })
        } catch {
          // NOTE: 若握手异常则交由下方 loadDashboard 进入手动输入兜底
        }
      }
      await loadDashboard()
    }
    void autoBootstrap()
  }, [loadDashboard])

  useLanWebSocket({
    channelPath: '/ws/admin',
    enabled: Boolean(dashboard && !needsAuth),
    onMessage: () => {
      void loadDashboard()
    },
  })

  const handleManualBootstrap = async () => {
    setAuthError('')
    try {
      await requestJson('/api/v1/admin/bootstrap-cookie', {
        method: 'POST',
        headers: { 'X-Bootstrap-Token': devBootstrapToken.trim() },
      })
      setDevBootstrapToken('')
      await loadDashboard()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '本机令牌校验失败')
    }
  }

  const handleSelectPreferredIp = async (ip: string) => {
    if (!dashboard) return
    await requestJson('/api/v1/admin/session', {
      method: 'PUT',
      body: JSON.stringify({
        title: dashboard.session.title,
        scene_preset: dashboard.session.scene_preset,
        join_mode: dashboard.session.join_mode,
        entry_pin: dashboard.session.entry_pin_preview || null,
        expected_capacity: dashboard.session.expected_capacity,
        allow_join: dashboard.session.allow_join,
        preferred_ip: ip,
      }),
    })
    await loadDashboard()
  }

  if (needsAuth) {
    return (
      <div style={{ maxWidth: 420, margin: '80px auto', background: 'var(--bg-panel)', padding: 24, borderRadius: 14 }}>
        <h2 style={{ marginBottom: 10 }}>本机导播控制台安全握手</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
          当前处于浏览器开发模式，请输入后端启动环境变量 HOST_ADMIN_TOKEN 换取 HttpOnly 会话：
        </p>
        <input
          type="password"
          style={{ width: '100%', marginBottom: 12 }}
          value={devBootstrapToken}
          onChange={(e) => setDevBootstrapToken(e.target.value)}
          placeholder="HOST_ADMIN_TOKEN"
        />
        {authError && <div style={{ color: 'var(--accent-red)', fontSize: 13, marginBottom: 10 }}>{authError}</div>}
        <button
          type="button"
          onClick={() => void handleManualBootstrap()}
          style={{ width: '100%', padding: '12px 0', background: 'var(--accent-gold)', color: '#111827' }}
        >
          验证本机导播权限
        </button>
      </div>
    )
  }

  if (!dashboard) {
    return <div style={{ padding: 32 }}>正在加载导播控制台...</div>
  }

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', padding: 18 }}>
      <NetworkHealthBanner
        network={dashboard.network}
        onlineCount={dashboard.online_count}
        onSelectIp={handleSelectPreferredIp}
        onLaunchStage={launchStageScreen}
      />

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <RosterManagerPanel
          session={dashboard.session}
          roster={dashboard.roster}
          onRefresh={loadDashboard}
        />
        <RaffleControlPanel
          prizes={dashboard.prizes}
          winners={dashboard.winners}
          survivorIds={dashboard.game.survivor_ids}
          snapshots={dashboard.snapshots}
          onRefresh={loadDashboard}
        />
      </div>

      <GameDirectorPanel game={dashboard.game} onRefresh={loadDashboard} />
    </div>
  )
}
```

创建 `frontend/src/main.tsx`：

```tsx
import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'

// NOTE: 严格使用路由级懒加载，使手机访问 #/m 时绝不下载大屏 Three.js 与控制台模块
const MobilePage = lazy(() => import('./pages/mobile-page'))
const StagePage = lazy(() => import('./pages/stage-page'))
const ConsolePage = lazy(() => import('./pages/console-page'))

function AppRouter() {
  const [hash, setHash] = useState<string>(() => window.location.hash || '#/console')

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash || '#/console')
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (hash.startsWith('#/m')) {
    return <MobilePage />
  }
  if (hash.startsWith('#/stage')) {
    return <StagePage />
  }
  return <ConsolePage />
}

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Suspense fallback={<div style={{ padding: 28, textAlign: 'center' }}>加载视图中...</div>}>
        <AppRouter />
      </Suspense>
    </StrictMode>,
  )
}
```

- [ ] **Step 4: 扩展自动化分包体积测试（验证手机端零 Three.js 且 Gzip `< 120KB`）并执行生产构建验证**

修改 `frontend/src/test/bundle-and-hooks.test.ts`：

```typescript
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { computeJitterReconnectDelay } from '../hooks/use-lan-web-socket'

describe('useLanWebSocket jitter backoff', () => {
  it('adds 500ms~2500ms jitter to prevent 1000-client reconnect thundering herd', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const delay = computeJitterReconnectDelay(attempt)
      expect(delay).toBeGreaterThanOrEqual(500)
      expect(delay).toBeLessThanOrEqual(8500)
    }
  })
})

describe('Mobile H5 bundle budget (< 120KB Gzip & zero Three.js leak)', () => {
  it('isolates stage-three-vendor away from mobile entry chunks', () => {
    const assetsDir = path.resolve(__dirname, '../../dist/assets')
    if (!fs.existsSync(assetsDir)) {
      return
    }
    const files = fs.readdirSync(assetsDir)
    const mobileChunks = files.filter(
      (f) => f.endsWith('.js') && !f.includes('stage') && !f.includes('console'),
    )
    let totalGzipBytes = 0
    for (const file of mobileChunks) {
      const raw = fs.readFileSync(path.join(assetsDir, file))
      expect(raw.toString('utf-8')).not.toContain('stage-three-vendor')
      totalGzipBytes += zlib.gzipSync(raw).byteLength
    }
    expect(totalGzipBytes).toBeLessThan(120 * 1024)
  })
})
```

Run:
```bash
cd frontend && pnpm build && pnpm test
```
Expected: `tsc --noEmit && vite build` 编译零错误通过，`stage-three-vendor-*.js` 独立拆出，Vitest 断言手机端 Gzip 总大小 `< 120KB` 全部 PASS！

- [ ] **Step 5: 提交导播控制台、懒加载入口与分包预算测试**

```bash
git add frontend/src/pages/console-page/ frontend/src/main.tsx frontend/src/test/bundle-and-hooks.test.ts
git commit -m "feat: add console virtualized roster, raffle/game panels, and <120KB mobile bundle test"
```

---

### Task 11: 实现 Tauri v2 原生双屏容器与 Python FastAPI 边车守护进程

**Files:**
- Create: `src-tauri/Cargo.toml`
- Create: `src-tauri/build.rs`
- Create: `src-tauri/tauri.conf.json`
- Create: `src-tauri/capabilities/default.json`
- Create: `src-tauri/src/lib.rs`
- Create: `src-tauri/src/main.rs`

- [ ] **Step 1: 创建 `src-tauri/Cargo.toml`、`build.rs`、`tauri.conf.json` 与 `capabilities/default.json`**

创建 `src-tauri/Cargo.toml`：

```toml
[package]
name = "lan-raffle-desktop"
version = "1.0.0"
description = "Offline-first LAN interactive raffle and party game desktop app"
authors = ["LAN Raffle Team"]
edition = "2021"

[lib]
name = "lan_raffle_lib"
crate-type = ["staticlib", "cdylib", "rlib"]

[build-dependencies]
tauri-build = { version = "2", features = [] }

[dependencies]
tauri = { version = "2", features = [] }
serde = { version = "1", features = ["derive"] }
serde_json = "1"
rand = "0.8"
```

创建 `src-tauri/build.rs`：

```rust
fn main() {
    tauri_build::build()
}
```

创建 `src-tauri/tauri.conf.json`：

```json
{
  "$schema": "https://schema.tauri.app/config/2",
  "productName": "局域网互动抽奖现场系统",
  "version": "1.0.0",
  "identifier": "com.lanraffle.desktop",
  "build": {
    "beforeDevCommand": "pnpm --dir frontend dev",
    "devUrl": "http://127.0.0.1:5173/#/console",
    "beforeBuildCommand": "pnpm --dir frontend build",
    "frontendDist": "../frontend/dist"
  },
  "app": {
    "windows": [
      {
        "label": "console",
        "title": "局域网互动抽奖 · 导播主控台",
        "width": 1380,
        "height": 860,
        "resizable": true
      }
    ],
    "security": {
      "csp": "default-src 'self' 'unsafe-inline' data: http://127.0.0.1:8765 ws://127.0.0.1:8765 http://127.0.0.1:5173 ws://127.0.0.1:5173"
    }
  },
  "bundle": {
    "icon": ["icons/icon.png"]
  }
}
```

创建 `src-tauri/capabilities/default.json`：

```json
{
  "$schema": "../gen/schemas/desktop-schema.json",
  "identifier": "default",
  "description": "Allow dual-screen stage window management and IPC commands",
  "windows": ["console", "stage"],
  "permissions": [
    "core:default",
    "core:window:default",
    "core:window:allow-create",
    "core:window:allow-set-fullscreen",
    "core:window:allow-set-focus"
  ]
}
```

- [ ] **Step 2: 实现 Rust 端 `HOST_ADMIN_TOKEN` 随机注入、FastAPI 子进程守护与副屏无边框全屏投放指令**

创建 `src-tauri/src/lib.rs`：

```rust
use rand::{distributions::Alphanumeric, Rng};
use std::path::PathBuf;
use std::process::{Child, Command};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, PhysicalPosition, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

struct SidecarGuard {
    bootstrap_token: String,
    child_proc: Mutex<Option<Child>>,
}

/// 向本机主控窗口返回一次性启动握手密钥以换取 HttpOnly Cookie
#[tauri::command]
fn get_bootstrap_token(state: State<'_, SidecarGuard>) -> String {
    state.bootstrap_token.clone()
}

/// 自动枚举显示器并将大屏展示端无边框全屏投放到 HDMI/LED 扩展屏
#[tauri::command]
fn open_stage_on_secondary_monitor(app: AppHandle) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("stage") {
        let _ = existing.set_focus();
        return Ok(());
    }

    let monitors = app.available_monitors().map_err(|e| e.to_string())?;
    let secondary = monitors.get(1).cloned();

    let stage_url = if cfg!(debug_assertions) {
        "http://127.0.0.1:5173/#/stage"
    } else {
        "http://127.0.0.1:8765/#/stage"
    };

    let mut builder = WebviewWindowBuilder::new(
        &app,
        "stage",
        WebviewUrl::External(stage_url.parse().map_err(|e: tauri::UrlError| e.to_string())?),
    )
    .title("局域网互动抽奖 · 大屏舞台");

    if let Some(target_monitor) = secondary {
        let pos: PhysicalPosition<i32> = *target_monitor.position();
        builder = builder
            .position(pos.x as f64, pos.y as f64)
            .decorations(false)
            .fullscreen(true);
    } else {
        builder = builder.inner_size(1280.0, 720.0).decorations(true);
    }

    builder.build().map_err(|e| e.to_string())?;
    Ok(())
}

fn spawn_fastapi_backend(token: &str) -> Option<Child> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let project_root = manifest_dir.parent()?.to_path_buf();
    let venv_python = if cfg!(target_os = "windows") {
        project_root.join(".venv").join("Scripts").join("python.exe")
    } else {
        project_root.join(".venv").join("bin").join("python")
    };
    let python_bin = if venv_python.exists() {
        venv_python
    } else {
        PathBuf::from("python3")
    };

    Command::new(python_bin)
        .current_dir(project_root.join("backend"))
        .env("HOST_ADMIN_TOKEN", token)
        .env("LAN_RAFFLE_PORT", "8765")
        .args(["-m", "uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8765"])
        .spawn()
        .ok()
}

pub fn run() {
    let random_token: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(40)
        .map(char::from)
        .collect();

    let child = spawn_fastapi_backend(&random_token);

    let app = tauri::Builder::default()
        .manage(SidecarGuard {
            bootstrap_token: random_token,
            child_proc: Mutex::new(child),
        })
        .invoke_handler(tauri::generate_handler![
            get_bootstrap_token,
            open_stage_on_secondary_monitor
        ])
        .build(tauri::generate_context!())
        .expect("error while building tauri application");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let guard = app_handle.state::<SidecarGuard>();
            if let Ok(mut proc_opt) = guard.child_proc.lock() {
                if let Some(mut child) = proc_opt.take() {
                    let _ = child.kill();
                }
            };
        }
    });
}
```

创建 `src-tauri/src/main.rs`：

```rust
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    lan_raffle_lib::run();
}
```

- [ ] **Step 3: 生成离线桌面图标并验证 Rust 容器编译通过（`cargo check`）**

Run:
```bash
mkdir -p src-tauri/icons && python3 -c "
import struct, zlib
from pathlib import Path
def make_png(w: int, h: int) -> bytes:
    raw = b''.join(b'\x00' + b'\xf5\xb9\x42\xff' * w for _ in range(h))
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw)) + chunk(b'IEND', b'')
Path('src-tauri/icons/icon.png').write_bytes(make_png(32, 32))
" && cd src-tauri && cargo check
```
Expected: `cargo check` 编译通过，退出码为 0。

- [ ] **Step 4: 全栈回归验证并提交 Tauri v2 双屏容器**

Run:
```bash
cd backend && ../.venv/bin/pytest -v && cd ../frontend && pnpm build && pnpm test
```
Expected: 后端 7 项测试全部 PASS，前端 TypeScript 与 Vite 分包构建成功且手机端 `<120KB` 断言 PASS。

```bash
git add src-tauri/
git commit -m "feat: add Tauri v2 dual-screen host container with FastAPI sidecar lifecycle guard"
```
