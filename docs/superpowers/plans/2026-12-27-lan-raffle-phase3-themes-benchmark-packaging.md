# 局域网桌面互动抽奖与现场游戏系统（第三阶段：多场景主题包、分轨音效、千人压测与跨平台打包）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 补齐活动现场最后一公里运营能力：支持三套 Stitch 级盛典主题皮肤一键切换、纯离线 Web Audio API 分轨舞台音效控台、开场前 1 分钟内置 1,000 虚拟观众协程压测自检器、多 Sheet 全景复盘 Excel 报表导出，以及 PyInstaller + Tauri v2 跨平台一键打包脚本。

**Architecture:** 复用五层后端架构与前端三端分包体系。复盘报表使用既有纯 Python `openpyxl` 零新增依赖；千人压测器在独立内存沙箱实例中并发运行虚拟协程并采集真实 `psutil` 内存与 `RLIMIT_NOFILE` 句柄水位，绝不污染真实场次数据；舞台分轨音效基于原生 Web Audio API 零 MP3 体积且仅大屏/控制台按需加载，严守手机端 `< 120KB Gzip` 红线。

---

### Task 1: 后端全景复盘 Excel 报表导出与内置 1,000 虚拟观众协程压测器
- **Files:** `backend/app/service/report_service.py`, `backend/app/service/loadtest_service.py`, `backend/app/schema/session_schema.py`, `backend/app/api/admin_router.py`, `backend/tests/test_phase3_report_and_benchmark.py`

### Task 2: 前端三套主题皮肤包（绛红丝绒 / 暗夜极光 / 液态钛银）与纯离线 Web Audio 分轨音效 Hook
- **Files:** `frontend/src/styles/global.css`, `frontend/src/hooks/use-stage-audio.ts`, `frontend/src/pages/stage-page/index.tsx`

### Task 3: 导播控制台「主题·压测与复盘」面板集成
- **Files:** `frontend/src/pages/console-page/ops-tools-panel.tsx`, `frontend/src/pages/console-page/index.tsx`

### Task 4: PyInstaller + Tauri v2 Sidecar 跨平台打包流水线与全栈终极验收
- **Files:** `scripts/build-sidecar.sh`, `scripts/build-release.sh`, `src-tauri/src/lib.rs`, `README.md`
