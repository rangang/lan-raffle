# 大屏独立倒计时模式设计文档

- 日期：2026-12-30
- 状态：待批准
- 范围：后端状态同步 + 主控台右侧遥控面板 + 大屏独立倒计时舞台（不含手机端改动）

## 1. 背景与意图

在跨年晚会、周年庆、发布会、年会开场或中场休息等现场活动中，导播需要将大屏切换为一个**独立、纯净、极具仪式感的倒计时画面**，用来承接跨年零点倒数、重要仪式开启、环节计时等场景；并在倒计时最后 10 秒推高现场氛围，归零瞬间通过**全屏礼花烟花 + 祝福语 + 礼花音效**将情绪推向高潮。

## 2. 目标、非目标与反目标

### 目标
- 大屏新增独立的 `countdown` 视觉模式，与现有抽奖视觉模式（3D 星河、双螺旋、老虎机等）平级，由主控台右侧「大屏显示与遥控」一键切换与实时同步。
- 支持**双模式计时**：
  - **目标时刻模式**（`target_time`）：指定具体日期时间，提供快捷按钮（如「今晚 00:00」「下一整点」），用于跨年与定点仪式。
  - **自由时长模式**（`duration`）：支持快捷预设（10 秒 / 1 分钟 / 3 分钟 / 5 分钟 / 10 分钟）与自定义分/秒，支持开始、暂停、继续、重置。
- 支持自定义**倒计时主题标题**、**副标题**以及**归零主祝福语 / 副祝福语**，并提供跨年/开场等快捷文案填充。
- 大屏具备清晰的三段演出节奏：
  1. **常规倒数**：超大等宽数字（自动适配 `天:时:分:秒` 或 `分:秒`）+ 动态进度光环 + 柔和氛围星尘粒子 + 主题标题。
  2. **最后 10 秒高燃冲刺**：超大居中单数字脉冲缩放 + 能量环加速 + 粒子加速 + 每秒倒数节拍音效（复用 `useStageAudio`）。
  3. **归零庆祝态**：全屏多波次 Canvas 礼花烟花 + 渐变光晕祝福语主/副标题 + 庆典礼花音效（`playFanfare`），持续绽放直到导播重置或切回抽奖模式。
- 视觉配色自动适配现有三套皮肤（`crimson` / `aurora` / `liquid`）与自定义主色（`custom_primary_color`）。

### 非目标
- **不改动观众手机端**（`mobile-page` 与手机端压缩同步帧协议保持零改动），现场迟到观众在倒计时期间仍可正常扫码入池与查票。
- 不持久化倒计时历史记录，不新增数据库表（沿用 `StageControlState` 内存态实时广播）。
- 不新增倒计时专属自定义音频上传通道（直接复用现有大屏音频遥控的 BGM、SFX、Fanfare 三轨和音量/静音控制）。

### 反目标（必须避免）
- **串台与误触发**：大屏处于倒计时模式时，不得显示奖项条与「开始抽奖」按钮，且必须禁用大屏端 `Space` 开奖与左右方向键切奖快捷键。
- **跨设备时钟漂移**：不得直接信任不同终端的本地系统时间差导致大屏与控台秒数错位；所有倒计时以服务端返回的 `server_now_ms` 计算时钟偏移进行校准。
- **静音策略下报错**：遵循现有 `useStageAudio` 规则，大屏静音或浏览器自动播放受限时不得抛错阻塞动画。

## 3. 实现方案选型

此前评估了两种方案：
- **方案一（已选定）：融入现有 `StageControlState` + 主控台右侧常驻「大屏显示与遥控」展开倒计时控制区**
  - 复用 `PUT /api/v1/admin/stage/control` 与现有 `stage_control` WebSocket 广播，无需新增路由或独立通道；导播在任意业务 Tab 都能随手切出倒计时或切回抽奖。
- **方案二（未采用）：新增左侧一级菜单「倒计时导播」+ 独立后端接口与大屏覆盖层**
  - 配置区更宽敞，但临场切屏需多跳一次导航，且前后端多维护一条独立状态链路，改动面偏大。

## 4. 详细设计

### 4.1 后端 Schema 与状态机（`backend/app/schema/session_schema.py` & `backend/app/service/session_service.py`）

1. **扩展 `StageVisualModeType`**：增加 `"countdown"`。
2. **新增 `CountdownState` 与 `CountdownUpdatePayload`**：
   - `mode: Literal["target_time", "duration"] = "duration"`
   - `status: Literal["idle", "running", "paused", "celebrating"] = "idle"`
   - `title: str = "重要时刻倒计时"`（max 40）
   - `subtitle: str = "全场聚焦 · 共同倒数"`（max 80）
   - `celebration_title: str = "新年快乐！"`（max 40）
   - `celebration_subtitle: str = "万事胜意 · 璀璨启程"`（max 80）
   - `duration_sec: int = 60`（ge 5, le 86400）
   - `remaining_ms: int = 60000`（ge 0）
   - `target_timestamp_ms: Optional[int] = None`（目标时刻模式下的 UTC 毫秒时间戳）
   - `end_at_ms: Optional[int] = None`（运行态下的目标结束 UTC 毫秒时间戳）
   - `server_now_ms: int`（服务端生成/下发状态时的 UTC 毫秒时间戳，供客户端计算时钟偏移）
3. **`StageControlState` 新增字段**：
   - `countdown: CountdownState = Field(default_factory=CountdownState)`
4. **`StageControlUpdateRequest` 新增字段**：
   - `countdown: Optional[CountdownUpdatePayload] = None`
   - `countdown_action: Optional[Literal["start", "pause", "resume", "reset", "celebrate"]] = None`
5. **服务端状态流转（`session_service.update_stage_control`）**：
   - 对用户输入的标题与祝福语使用 `sensitive_filter.sanitize_plain_text` 清洗。
   - `start`：
     - `duration` 模式：以 `duration_sec * 1000`（若当前已暂停则按 `remaining_ms`）计算 `end_at_ms = now_ms + ms`，状态置为 `running`。
     - `target_time` 模式：校验 `target_timestamp_ms` 存在；若 `target_timestamp_ms <= now_ms`，直接进入 `celebrating`，否则 `end_at_ms = target_timestamp_ms`、状态置为 `running`。
   - `pause`（仅 `duration` 模式运行中生效）：计算 `remaining_ms = max(0, end_at_ms - now_ms)`，清空 `end_at_ms`，状态置为 `paused`。
   - `resume`（仅 `duration` 模式暂停中生效）：若 `remaining_ms <= 0` 则进入 `celebrating`，否则 `end_at_ms = now_ms + remaining_ms`，状态置为 `running`。
   - `reset`：清空 `end_at_ms`，`remaining_ms = duration_sec * 1000`，状态置为 `idle`。
   - `celebrate`：直接置为 `celebrating`、`remaining_ms = 0`（供导播彩排测试烟花或手动提前引爆）。
   - 每次 `get_stage_init_data`、`get_admin_dashboard_data` 与 `update_stage_control` 返回前，动态刷新 `countdown.server_now_ms = int(time.time() * 1000)`，确保大屏重连也能准确校时。

### 4.2 主控台右侧遥控区（`frontend/src/pages/console-page/stage-control-panel.tsx`）

- 在「舞台视觉模式」按钮网格中新增「**倒计时**」（`countdown`）按钮。
- 当 `stageControl.visual_mode === 'countdown'` 时，在「舞台视觉模式」下方展开紧凑的**倒计时控场面板**（独立子组件 `countdown-control-section.tsx`，保持单文件职责清晰）：
  - **状态徽章与实时剩余时间预览**：与大屏同源计算，导播无需回头看大屏即可掌握剩余秒数。
  - **计时模式切换**：`自由时长` / `目标时刻` 两段式切换。
    - 自由时长：快捷预设按钮（`10秒`、`1分`、`3分`、`5分`、`10分`）+ 自定义分/秒输入。
    - 目标时刻：`datetime-local` 选择器 + 快捷按钮（`跨年 00:00`、`下一整点`）。
  - **文案设置**：倒计时标题、归零主祝福语、归零副祝福语（带一键套用预设，如「跨年盛典」「活动开场」），支持失焦或点击「应用文案」同步。
  - **核心控制按钮**：主按钮（开始 / 暂停 / 继续）、重置、测试烟花庆祝。

### 4.3 大屏倒计时舞台（`frontend/src/pages/stage-page/countdown-stage-canvas.tsx`）

- **舞台接入**（`frontend/src/pages/stage-page/index.tsx`）：
  - `effectiveVisualTheme` 保留原抽奖主题类型，新增判断 `const isCountdownMode = stageControl.visual_mode === 'countdown'`。
  - 当 `gameState.active_game === 'idle' && isCountdownMode` 时，中央主舞台渲染 `<CountdownStageCanvas />`；同时自动隐藏顶部奖项条、底部开奖按钮，并禁用 `Space` 开奖和左右方向键切奖快捷键（保留 `F` 键全屏与二维码开关）。
- **大屏三段演出与 Canvas 粒子**：
  - 全屏 Canvas 负责背景星尘流光、倒计时能量环（常规态平滑流转、最后 10 秒脉冲发光）、以及归零后的**多波次礼花烟花**（升空尾迹 + 球形/环形/柳丝爆裂粒子 + 重力衰减 + 柔和余晖），使用 `resolveCanvasThemePalette` 融合当前主题主色、香槟金与暖红/极光点缀。
  - **待机态（`idle`）**：展示主题标题、静态/微呼吸的预设时长或目标时刻提示（如“准备就绪 · 即将开始”）。
  - **常规倒数（剩余 > 10s）**：展示主题标题、超大等宽倒计时数字（支持 `DD 天 HH:MM:SS` / `HH:MM:SS` / `MM:SS` 自动切换），底部附副标题。
  - **最后 10 秒冲刺（0 < 剩余 ≤ 10s）**：切换为超大居中单数字（`10` ~ `1`），每次整秒跳变触发弹性放大入场动画与脉冲光环扩散，并回调触发 `playCountdownTick(remainingSec)` 节拍音效（最后 3 秒音调升高增强紧张感）。
  - **归零庆祝（`celebrating` 或倒数自然归零）**：立即触发 `playFanfare()`，切换至全屏烟花 + 大号庆典祝福语主/副标题入场动画，持续循环燃放礼花直至导播重置或切回其他模式。
- **音效扩展**（`frontend/src/hooks/use-stage-audio.ts`）：
  - 新增 `playCountdownTick(remainingSec: number)` 方法，使用纯离线 Web Audio API 合成清脆有质感的倒数节拍声（10~4 秒低沉稳重脉冲，3~1 秒高音提示脉冲），完全受 `masterMuted` 与 `sfxVolume` 统一控制。

## 5. 测试与验收标准

- **后端单测**（`backend/tests/`）：覆盖 `countdown` 模式切换、目标时刻/自由时长状态机（`start` / `pause` / `resume` / `reset` / `celebrate`）、目标时刻已过自动进入庆祝态、文案敏感词/文本清洗、以及非本机越权拦截。
- **前端类型检查与构建**：`tsc` 与 Vite 生产构建零错误通过，现有单测继续通过。
- **交互验收**：主控台切入倒计时后大屏即时同步，抽奖按钮与快捷键被正确屏蔽，最后 10 秒有脉冲动画与节拍音效，归零后全屏绽放烟花并展示自定义祝福语，切回任意抽奖模式后恢复正常抽奖体验。

## 6. 留给实现阶段决定的细节
- Canvas 烟花粒子数量与 DPR 适配上限（确保 4K 大屏下稳定 60fps 且不拖慢同机控台）。
- 右侧倒计时控场区的具体折叠/间距样式细节，以不挤压原有「元素显隐」与「音频控制」区域为准。
