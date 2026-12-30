# 大屏独立倒计时模式实现计划

> **面向 AI 代理的工作者：** 必需子技能：使用 subagent-driven-development（推荐）或 executing-plans 逐任务实现此计划。步骤使用复选框（`- [ ]`）语法来跟踪进度。

**目标：** 为大屏新增独立的 `countdown` 视觉模式，支持「目标时刻」与「自由时长」双模式计时、最后 10 秒高燃脉冲冲刺（带节拍音效）以及归零全屏 Canvas 礼花烟花与自定义祝福语（带礼花音效），由主控台右侧「大屏显示与遥控」实时操控。

**架构：** 复用现有 `StageControlState` 与 `PUT /api/v1/admin/stage/control` + WebSocket `stage_control` 广播链路，在其中挂载 `countdown` 状态对象和 `countdown_action` 状态机，服务端统一下发 `server_now_ms` 供客户端做时钟偏移校准。前端拆分为纯时间计算工具 `utils/countdown.ts`、大屏音效节拍扩展 `use-stage-audio.ts`、大屏独立舞台 `countdown-stage-canvas.tsx` 以及主控台右侧紧凑控场组件 `countdown-control-section.tsx`，观众手机端零改动。

**技术栈：** Python 3.10+ / FastAPI / Pydantic v2 / pytest；React 19 / TypeScript / Tailwind CSS v4 / HTML5 Canvas 2D / Web Audio API / Vitest。

**规格：** [2026-12-30-stage-countdown-mode-design.md](file:///d:/RG_Projects/lan-raffle/docs/superpowers/specs/2026-12-30-stage-countdown-mode-design.md)

## 全局约束

- 所有注释、回复、UI 文案使用简体中文；代码标识符使用英文，不使用拼音。
- 后端遵循 api / service / schema 分层，禁止在 api 层直接写业务逻辑，输入必须经 Pydantic 校验并使用 `sensitive_filter.sanitize_plain_text` 清洗。
- 前端遵循函数组件 + TypeScript + 自定义 Hook，禁止 `dangerouslySetInnerHTML`，严禁向移动端入口（`mobile-page`）泄漏大屏代码或破坏 `< 120KB Gzip` 预算。
- 大屏处于倒计时模式时，必须隐藏顶部奖项条与底部开奖按钮，并禁用 `Space` 开奖与 `ArrowLeft`/`ArrowRight` 切奖快捷键。
- 所有时间倒数基于 `server_now_ms` 计算客户端时钟偏移，禁止直接依赖本机与服务端一致的系统时钟。

## 审查重点（Review Focus）

1. **目标时刻设为已过去的过去时间点并点击开始**：服务端不得卡在 `running` 态或产出负数时间，应直接流转至 `celebrating` 态且 `remaining_ms = 0`。
2. **自由时长运行中修改文案（标题/祝福语）**：不应重置或打断正在运行的 `end_at_ms` 计时；仅在 `idle` 态修改 `duration_sec` 时才同步刷新 `remaining_ms`。
3. **目标时刻模式误发 `pause` / `resume` 指令**：目标时刻不可暂停，服务端应安全忽略或返回清晰 400 错误，不能把 `end_at_ms` 清空导致倒计时停死。
4. **大屏刷新重连时处于 `celebrating` 态**：不应因组件重新挂载而重复误播礼花音效或卡在静态页；应直接呈现持续燃放的烟花与祝福语，且仅在从倒数自然归零或从非 `celebrating` 切换进 `celebrating` 的瞬间触发 `playFanfare()`。
5. **倒计时模式下按 `Space` 或左右方向键**：大屏不得触发抽奖或切换奖项，但按 `F` 键仍应能正常切换全屏。

---

## 文件结构

- 修改：`backend/app/schema/session_schema.py` — 扩展 `StageVisualModeType`，新增 `CountdownState`、`CountdownUpdatePayload` 及 `StageControlState`/`StageControlUpdateRequest` 倒计时字段。
- 修改：`backend/app/service/session_service.py` — 实现倒计时状态机（`start`/`pause`/`resume`/`reset`/`celebrate`）、文案清洗、以及 `server_now_ms` 动态刷新辅助函数。
- 创建：`backend/tests/test_stage_countdown.py` — 覆盖倒计时 API 鉴权、双模式状态流转、过去时间点边界、运行中改文案不重置计时、以及 `GET /api/v1/stage/init` 与 `GET /api/v1/admin/dashboard` 实时 `server_now_ms` 同步。
- 修改：`frontend/src/types/domain.ts` — 同步前后端倒计时类型定义。
- 创建：`frontend/src/utils/countdown.ts` — 纯函数：时钟偏移校准、剩余毫秒计算、格式化（`DD天 HH:MM:SS` / `HH:MM:SS` / `MM:SS`）、快捷目标时刻计算（跨年 00:00、今晚 00:00、下一整点）。
- 创建：`frontend/src/test/countdown.test.ts` — Vitest 单测覆盖 `utils/countdown.ts` 的时钟偏移、格式化与边界值。
- 修改：`frontend/src/hooks/use-stage-audio.ts` — 新增 `playCountdownTick(remainingSec: number)` Web Audio 倒数节拍合成。
- 创建：`frontend/src/pages/stage-page/countdown-stage-canvas.tsx` — 全屏 Canvas 倒计时舞台（常规倒数 + 最后 10 秒冲刺脉冲 + 归零全屏多波次礼花烟花与祝福语）。
- 修改：`frontend/src/pages/stage-page/index.tsx` — 接入 `countdown` 模式渲染、隐藏奖项条与开奖按钮、屏蔽抽奖快捷键、透传 `playCountdownTick` 与 `playFanfare`。
- 创建：`frontend/src/pages/console-page/countdown-control-section.tsx` — 右侧栏紧凑倒计时控场面板（双模式、快捷预设、文案编辑、启停/重置/测试烟花、实时剩余时间预览）。
- 修改：`frontend/src/pages/console-page/stage-control-panel.tsx` 与 `frontend/src/pages/console-page/index.tsx` — 视觉模式按钮新增「倒计时」，选中时展开 `CountdownControlSection`，补充默认状态。

---

### 任务 1：后端倒计时 Schema、状态机与 API 单测

**文件：**
- 修改：`backend/app/schema/session_schema.py`
- 修改：`backend/app/service/session_service.py`
- 测试：`backend/tests/test_stage_countdown.py`

- [ ] **步骤 1：编写失败的后端测试 `backend/tests/test_stage_countdown.py`**

覆盖以下测试用例：
1. `test_countdown_requires_admin_auth`：未鉴权调用 `PUT /api/v1/admin/stage/control` 切入 `countdown` 返回 `403`。
2. `test_countdown_duration_lifecycle`：自由时长模式 `60s` → `start`（`status == "running"`，`end_at_ms > server_now_ms`）→ 运行中修改 `title`/`celebration_title`（`end_at_ms` 不变且保持 `running`）→ `pause`（`status == "paused"`，`end_at_ms is None`，`0 < remaining_ms <= 60000`）→ `resume`（`status == "running"`，`end_at_ms` 重新生成）→ `celebrate`（`status == "celebrating"`，`remaining_ms == 0`）→ `reset`（`status == "idle"`，`remaining_ms == 60000`）。
3. `test_countdown_target_time_and_past_timestamp`：目标时刻模式设置未来时间戳 → `start` 进入 `running` 且 `end_at_ms == target_timestamp_ms`；对目标时刻模式发送 `pause` 返回 `400`；设置已过去的 `target_timestamp_ms` 并 `start` 直接进入 `celebrating` 且 `remaining_ms == 0`。
4. `test_countdown_text_sanitization_and_init_server_now`：含控制字符/首尾空白的标题与祝福语被清洗；调用 `GET /api/v1/stage/init` 返回的 `stage_control.countdown.server_now_ms` 为正整数且随时间递增。

- [ ] **步骤 2：运行测试验证失败**

运行：`.venv\Scripts\pytest.exe backend/tests/test_stage_countdown.py -v`
预期：FAIL（`StageVisualModeType` 不含 `"countdown"`，`StageControlState` 无 `countdown` 字段）。

- [ ] **步骤 3：扩展 `backend/app/schema/session_schema.py`**

在 `StageVisualModeType` 中增加 `"countdown"`；新增：
- `CountdownModeType = Literal["target_time", "duration"]`
- `CountdownStatusType = Literal["idle", "running", "paused", "celebrating"]`
- `CountdownActionType = Literal["start", "pause", "resume", "reset", "celebrate"]`
- `CountdownState(BaseModel)`：包含规格 4.1 全部字段及默认值（`server_now_ms: int = Field(default_factory=lambda: int(time.time() * 1000))`）。
- `CountdownUpdatePayload(BaseModel)`：所有可配置字段均 `Optional`（`mode`, `title`, `subtitle`, `celebration_title`, `celebration_subtitle`, `duration_sec`, `target_timestamp_ms`）。
- 在 `StageControlState` 增加 `countdown: CountdownState = Field(default_factory=CountdownState)`，在 `StageControlUpdateRequest` 增加 `countdown: Optional[CountdownUpdatePayload] = None` 与 `countdown_action: Optional[CountdownActionType] = None`。

- [ ] **步骤 4：在 `backend/app/service/session_service.py` 实现倒计时状态机与时间刷新**

新增 `with_fresh_stage_control_clock(stage_control: Optional[StageControlState]) -> StageControlState`，返回刷新了 `countdown.server_now_ms = int(time.time() * 1000)` 的副本（若 `running` 且 `end_at_ms <= now_ms` 可同步算出 `remaining_ms = 0`），并在 `get_admin_dashboard_data` 与 `get_stage_init_data` 中调用。
在 `update_stage_control` 中处理 `payload.countdown`（合并可配置字段并调用 `sensitive_filter.sanitize_plain_text` 清洗文案；若 `status == "idle"` 且改了 `duration_sec` 则同步 `remaining_ms = duration_sec * 1000`）与 `payload.countdown_action`（按规格 4.1 与审查重点 1~3 执行状态流转，目标时刻模式调用 `pause`/`resume` 抛出 `ValueError` 返回 400）。
同步确认 `backend/app/api/admin_router.py` 的 `update_stage_control_endpoint` 捕获 `(PermissionError, ValueError)` 并通过 `_translate_service_error` 转换。

- [ ] **步骤 5：运行后端测试验证通过**

运行：`.venv\Scripts\pytest.exe backend/tests/test_stage_countdown.py -v`
预期：全部 PASS；再运行全量后端测试 `.venv\Scripts\pytest.exe backend/tests -q` 确认无回归。

- [ ] **步骤 6：Commit**

```bash
git add backend/app/schema/session_schema.py backend/app/service/session_service.py backend/app/api/admin_router.py backend/tests/test_stage_countdown.py
git commit -m "feat(backend): add stage countdown mode state machine and clock sync"
```

---

### 任务 2：前端倒计时类型、纯时间计算工具与音频节拍扩展

**文件：**
- 修改：`frontend/src/types/domain.ts`
- 创建：`frontend/src/utils/countdown.ts`
- 创建：`frontend/src/test/countdown.test.ts`
- 修改：`frontend/src/hooks/use-stage-audio.ts`

- [ ] **步骤 1：在 `frontend/src/types/domain.ts` 同步倒计时类型**

新增 `CountdownMode`、`CountdownStatus`、`CountdownAction`、`CountdownState`、`CountdownUpdatePayload`，并将 `'countdown'` 加入 `StageVisualMode`（注意保持 `VisualTheme` 不变，避免奖项视觉主题下拉框出现倒计时）。同步更新 `StageControlState` 与 `StageControlUpdatePayload`。

- [ ] **步骤 2：编写失败的前端单测 `frontend/src/test/countdown.test.ts`**

测试 `utils/countdown.ts` 导出的纯函数：
- `computeCountdownRemainingMs(countdown, localNowMs, clockOffsetMs)`：覆盖 `idle`、`paused`、`celebrating`、`running`（含正/负时钟偏移）与归零钳位至 `0`。
- `formatCountdownDisplay(remainingMs)`：覆盖 `>= 1 天`（返回 `days` 与 `HH:MM:SS`）、`>= 1 小时`（`HH:MM:SS`）、`< 1 小时`（`MM:SS`）、以及 `0ms`（`00:00`）。
- `computeNextMidnightMs(baseDate)`、`computeNextNewYearMs(baseDate)`、`computeNextTopOfHourMs(baseDate)`：验证快捷目标时刻计算准确（含跨年年份边界，如 `2026-12-30` → `2027-01-01 00:00:00`）。

- [ ] **步骤 3：运行 Vitest 验证失败**

运行：`pnpm --dir frontend test -- src/test/countdown.test.ts`
预期：FAIL，模块 `../utils/countdown` 不存在。

- [ ] **步骤 4：实现 `frontend/src/utils/countdown.ts` 并扩展 `frontend/src/hooks/use-stage-audio.ts`**

- 在 `frontend/src/utils/countdown.ts` 中导出 `DEFAULT_COUNTDOWN_STATE`、`COUNTDOWN_DURATION_PRESETS`、`COUNTDOWN_COPY_PRESETS`、上述时间计算与格式化函数，以及 `toDatetimeLocalInputValue(timestampMs)` / `parseDatetimeLocalInputValue(value)`。
- 在 `frontend/src/hooks/use-stage-audio.ts` 中新增 `playCountdownTick(remainingSec: number): void` 到 `StageAudioControls` 接口及返回值：基于现有 `ensureContext()` 与 `masterMutedRef`/`sfxVolumeRef`，用短促合成音区分 `10~4` 秒（稳重低频脉冲）与 `3~1` 秒（明亮高频提示音）。

- [ ] **步骤 5：运行前端单测与类型检查验证通过**

运行：`pnpm --dir frontend test -- src/test/countdown.test.ts`
预期：全部 PASS。

- [ ] **步骤 6：Commit**

```bash
git add frontend/src/types/domain.ts frontend/src/utils/countdown.ts frontend/src/test/countdown.test.ts frontend/src/hooks/use-stage-audio.ts
git commit -m "feat(frontend): add countdown domain types, time utils, and audio tick"
```

---

### 任务 3：大屏独立倒计时舞台与全屏烟花演出

**文件：**
- 创建：`frontend/src/pages/stage-page/countdown-stage-canvas.tsx`
- 修改：`frontend/src/pages/stage-page/index.tsx`

- [ ] **步骤 1：创建 `frontend/src/pages/stage-page/countdown-stage-canvas.tsx`**

实现组件 `CountdownStageCanvas({ countdown, themeSkin, customPrimaryColor, onTick, onCelebrate })`：
- **时钟校准**：每当 `countdown.server_now_ms` 变更时记录 `clockOffsetRef = countdown.server_now_ms - Date.now()`；以 `requestAnimationFrame`（或高频 tick）计算实时 `remainingMs` 并驱动视图。
- **Canvas 2D 背景与烟花引擎**：
  - 使用 `resolveCanvasThemePalette` 读取当前皮肤与自定义主色，限制 DPR 上限为 `2` 以保证 4K 流畅度。
  - 常规态与待机态：柔和深空星尘粒子 + 居中流光进度圆环（`duration` 态按已过比例绘弧，`target_time` 态按秒针周期平滑旋转）。
  - 最后 10 秒冲刺态（`isFinalTen = status === 'running' && remainingSec >= 1 && remainingSec <= 10`）：能量环加速扩张、星尘径向加速、超大居中单数字（`10` ~ `1`）每次整秒跳变触发弹性缩放动画，并调用 `onTick(remainingSec)`（同一秒仅触发一次）。
  - 归零庆祝态（`status === 'celebrating'` 或 `status === 'running'` 自然倒数到 `0`）：多波次全屏礼花烟花（火箭升空尾迹 → 球形/双环/柳丝爆裂粒子 + 重力下坠 + 闪烁星屑），同时叠加渐变光晕的主祝福语与副祝福语入场动效。
- **防重复音效（对应审查重点 4）**：用 ref 记录上一次是否处于庆祝态，仅在**非庆祝态 → 庆祝态**的跳变瞬间调用 `onCelebrate()`，首次挂载即处于 `celebrating` 时不误播。

- [ ] **步骤 2：将 `CountdownStageCanvas` 接入 `frontend/src/pages/stage-page/index.tsx`**

- 更新 `DEFAULT_STAGE_CONTROL` 包含 `countdown: DEFAULT_COUNTDOWN_STATE`。
- 定义 `const isCountdownMode = stageControl.visual_mode === 'countdown'`；`effectiveVisualTheme` 在 `countdown` 模式下仍安全回退至 `activePrize?.visual_theme ?? 'sphere_3d'`。
- 在以下 4 处隔离倒计时与抽奖逻辑：
  1. 顶栏奖项条：增加 `&& !isCountdownMode`。
  2. 底部快捷开奖按钮：增加 `&& !isCountdownMode`。
  3. 键盘事件监听器（对应审查重点 5）：`Space` 开奖与 `ArrowLeft`/`ArrowRight` 切奖条件增加 `&& !isCountdownMode`；`F` 全屏保持可用。
  4. 中央主舞台：当 `gameState.active_game === 'idle' && isCountdownMode` 时渲染 `<CountdownStageCanvas countdown={stageControl.countdown} themeSkin={themeSkin} customPrimaryColor={customConfig?.custom_primary_color} onTick={playCountdownTick} onCelebrate={playFanfare} />`。

- [ ] **步骤 3：运行类型检查与构建验证**

运行：`pnpm --dir frontend typecheck`
预期：零错误通过。

- [ ] **步骤 4：Commit**

```bash
git add frontend/src/pages/stage-page/countdown-stage-canvas.tsx frontend/src/pages/stage-page/index.tsx
git commit -m "feat(stage): add fullscreen countdown stage with final-10s pulse and fireworks"
```

---

### 任务 4：主控台右侧倒计时控场面板与全链路验证

**文件：**
- 创建：`frontend/src/pages/console-page/countdown-control-section.tsx`
- 修改：`frontend/src/pages/console-page/stage-control-panel.tsx`
- 修改：`frontend/src/pages/console-page/index.tsx`

- [ ] **步骤 1：创建 `frontend/src/pages/console-page/countdown-control-section.tsx`**

实现组件 `CountdownControlSection({ countdown, disabled, onUpdate })`：
- **顶部实时状态条**：展示当前状态徽章（待机 / 倒数中 / 已暂停 / 烟花庆祝中）与实时校时后的剩余时间读数。
- **双模式切换**：`自由时长` / `目标时刻`。
  - 自由时长：快捷按钮（`10秒`、`1分`、`3分`、`5分`、`10分`）+ 自定义分钟/秒数输入框（点击预设或失焦同步）。
  - 目标时刻：`datetime-local` 输入框 + 快捷按钮（`今晚 00:00`、`跨年 00:00`、`下一整点`）。
- **文案与快捷模板**：提供「跨年盛典」「活动开场」「中场休息」三个一键填充模板，以及倒计时标题、归零主祝福语、归零副祝福语输入框与「同步文案」按钮。
- **核心操作按钮**：
  - 主按钮随状态切换：`开始倒计时`（`idle`/`celebrating`） / `暂停`（`duration` 运行中） / `继续`（`paused`）；`target_time` 运行中显示「运行中」并仅允许重置或立即庆祝。
  - 次按钮：`重置`（`countdown_action: 'reset'`）、`烟花庆祝`（`countdown_action: 'celebrate'`）。

- [ ] **步骤 2：更新 `stage-control-panel.tsx` 与 `console-page/index.tsx`**

- `stage-control-panel.tsx`：在 `VISUAL_MODE_OPTIONS` 中新增 `{ value: 'countdown', label: '倒计时' }`；当 `stageControl.visual_mode === 'countdown'` 时在「舞台视觉模式」区块下渲染 `<CountdownControlSection />`，复用 `sendControlUpdate` 提交 `countdown` 和 `countdown_action`。
- `console-page/index.tsx`：为 `DEFAULT_STAGE_CONTROL` 补齐 `countdown: DEFAULT_COUNTDOWN_STATE`。

- [ ] **步骤 3：全链路构建、测试与代码规范验证**

依次运行：
1. `pnpm --dir frontend build`（验证 TypeScript 编译 + Vite 生产打包）
2. `pnpm --dir frontend test`（验证含 `countdown.test.ts` 与 `bundle-and-hooks.test.ts` 的 `< 120KB Gzip` 移动端预算测试全部通过）
3. `pnpm --dir frontend lint`（验证无 ESLint 报错）
4. `.venv\Scripts\pytest.exe backend/tests -q`（验证全量后端单测通过）

- [ ] **步骤 4：Commit**

```bash
git add frontend/src/pages/console-page/countdown-control-section.tsx frontend/src/pages/console-page/stage-control-panel.tsx frontend/src/pages/console-page/index.tsx
git commit -m "feat(console): add countdown control section in stage remote panel"
```
