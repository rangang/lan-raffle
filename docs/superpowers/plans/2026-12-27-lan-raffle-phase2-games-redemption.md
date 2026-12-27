# 局域网桌面互动抽奖与现场游戏系统（第二阶段：进阶游戏矩阵与门店防刷核销）实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task.

**Goal:** 在第一阶段千人级核心底座与绛红丝绒视觉体系之上，补齐三大进阶爆款互动游戏（疯狂数钞票晋级赛、心有灵犀多数派挑战 & 节目打分器、马赛克大揭秘猜图/猜歌王）以及门店防刷限流与核销实时推送闭环。

**Architecture:** 复用第一阶段五层后端架构、`AsymmetricBroadcastHub` 15Hz/1Hz 非对称广播通道与前端 Vite 分包体系。所有新增高频游戏交互均在 `InMemoryGameEngine` 内无锁原子累加，仅在结算瞬间落盘 `GameRound`；大屏马赛克逐级清晰与内置离线谜题完全在前端本地 Canvas 渲染，零局域网多媒体带宽消耗；手机端零新增第三方依赖，继续严守首屏 Gzip `< 120KB` 预算。

**Tech Stack:** Python 3.12+ (FastAPI, SQLAlchemy 2.0 Async, Pydantic v2, pytest), React 19 + TypeScript + Vite 6 (Vitest), Tauri v2.

---

### Task 1: 后端三大进阶游戏状态机与 WebSocket 协议扩展
- **Files:** `backend/app/schema/game_schema.py`, `backend/app/service/game_engine_service.py`, `backend/app/api/ws_gateway.py`, `backend/tests/test_phase2_games.py`
- **Features:**
  1. `cash_rush`（疯狂数钞票）：`cash_start`（支持初赛/决赛模式）、`cash_finish`（计算总额、Top 10，按 `qualify_top_n` 沉淀晋级决赛名单 `cash_finalist_ids` 并归档 `GameRound`）；手机上行 `cash_batch`（200ms 聚合限幅 `[1, 25]`，决赛模式仅允许晋级者计分）。
  2. `majority_vote`（心有灵犀多数派 & 节目打分）：`majority_push_topic`（2~6 选项）、`majority_reveal`（统计全票分布，最高票选项为多数派、全员累计默契积分 +1，最低非零票选项抽中「全场显眼包」特写并归档）。
  3. `mosaic_reveal`（马赛克大揭秘猜图/猜歌王）：`mosaic_start`（记录服务端 `time.monotonic()` 起始时间、`puzzle_key`、`duration_sec`、2~4 选项与正确答案）、`mosaic_reveal_answer`（公布答案并归档）；手机上行 `mosaic_guess`（首次答对按服务端权威耗时计算 `score = max(100, 1000 - int(elapsed_ms * 900 / (duration_sec * 1000)))`，按得分降序输出 Top 5）。
  4. `build_compact_mobile_frame()` 保持精简，携带当前进阶游戏关键摘要字段（`g`, `p`, `oc`, `ct` 数钞票总额, `cf` 是否决赛轮）。

### Task 2: 后端门店防刷限流与核销实时单播推送增强
- **Files:** `backend/app/core/rate_limiter.py`, `backend/app/service/roster_service.py`, `backend/app/api/participant_router.py`, `backend/app/api/admin_router.py`, `backend/tests/test_store_antifraud_and_redemption.py`
- **Features:**
  1. 轻量内存滑动窗口限流器 `SlidingWindowRateLimiter`（按来源 IP 限制 60 秒内最多 5 次新入池申请，防止现场清除 Cookie 恶意刷号；测试/本机回环可配置或显式验证）。
  2. 同一场次下，非空 `identifier_code`（如小票单号/手机号后 4 位）防重复入池校验（`whitelist_or_apply` 匹配预设池激活仍正常放行，但已被占用的非空标识码严禁第二台手机重复提交）。
  3. 控制台核销 `POST /api/v1/admin/raffle/redeem` 成功后，通过 `broadcast_hub.unicast_to_participant` 向中奖者手机实时单播 `{"type": "ticket_redeemed", "win_record_id": ...}`。

### Task 3: 前端领域类型扩展、手机端三大进阶游戏手柄与实时核销状态翻转
- **Files:** `frontend/src/types/domain.ts`, `frontend/src/pages/mobile-page/mobile-game-pad.tsx`, `frontend/src/pages/mobile-page/index.tsx`
- **Features:**
  1. 疯狂数钞票手柄：单指垂直上滑（`touchmove` 向上滑动 `> 26px` 计数）+ 点击双模兼容，本地 `200ms` 微批发送 `cash_batch`，带玫瑰香槟礼券上飞计数反馈。
  2. 心有灵犀投票手柄：2~6 个大热区选项按钮单次点选发送 `majority_vote`。
  3. 马赛克大揭秘抢答手柄：看大屏逐级清晰画面后极速点选发送 `mosaic_guess`。
  4. 手机端监听 `ticket_redeemed` 事件，实时将对应中奖券状态翻转为 `redeemed`（无需刷新页面）。

### Task 4: 前端大屏三大进阶游戏舞台（绛红丝绒·摩登晚宴风）
- **Files:** `frontend/src/pages/stage-page/stage-phase2-games.tsx`, `frontend/src/pages/stage-page/stage-game-arena.tsx`
- **Features:**
  1. `cash_rush` 大屏：全场总额突破大字计数器、初赛/决赛徽章、个人手速 Top 10 榜与晋级人数提示。
  2. `majority_vote` 大屏：实时投票光学柱状分布、多数派胜出高亮、「全场显眼包」玫瑰金趣味特写铭牌。
  3. `mosaic_reveal` 大屏：100% 离线 Canvas 动态绘制 4 套内置趣味视觉谜题（咖啡杯 / 火箭 / 吉他 / 钻石）或导播自定义本地图片，随时间由 `8×8` 高糊像素平滑逐级清晰至高清原图 + 极速猜中积分榜 Top 5。

### Task 5: 导播控制台进阶游戏切场、门店核销台搜索增强与全栈回归验收
- **Files:** `frontend/src/pages/console-page/game-director-panel.tsx`, `frontend/src/pages/console-page/raffle-control-panel.tsx`, `frontend/src/test/bundle-and-hooks.test.ts`
- **Features:**
  1. 导播台新增疯狂数钞票（开赛/晋级人数设置/结算进入决赛）、心有灵犀（出题/揭晓多数派与显眼包）、马赛克大揭秘（选谜题/开始 15s 揭秘/公布答案）全套控制卡片。
  2. 核销台新增核销进度统计与按姓名/核销码即时筛选列表，一键核销。
  3. 跑通后端全套 `pytest`、前端 `pnpm build && pnpm test`（断言手机端 Gzip 依然 `< 120KB` 且无 Three.js/GSAP 泄漏）与 Tauri `cargo check`。
