# 星河抽奖 · 局域网互动抽奖现场系统（LAN Raffle Interactive Engine）

面向年会盛典、品牌发布会、门店大促与千人峰会的 **纯本地离线、零云端依赖** 三端互动抽奖与暖场游戏桌面系统。基于 **Tauri v2 + React 19 + TypeScript + FastAPI + SQLite WAL** 构建，一台主机即可在局域网内稳定承载 500~1,000 人同时扫码入场与高频互动。

> 🌐 **官方网站与完整图文文档站**：[https://raffle.ggbbx.cn](https://raffle.ggbbx.cn)（本地预览：`cd website && pnpm install && pnpm dev`）  
> ⚡ **桌面端国内加速下载与更新**：[官网下载中心](https://raffle.ggbbx.cn/download)（由 `dl-raffle.ggbbx.cn` Cloudflare Worker 加速） · [GitHub Releases](https://github.com/rangang/lan-raffle/releases/latest)

---

## 一、界面预览与三端功能导览

> 以下截图均来自本地离线实机运行画面（默认采用 **绛红丝绒·摩登晚宴风**，支持一键切换暗夜极光 / 液态钛银皮肤或自定义主色）。

### 1. 大屏展示舞台（`/#/stage`）—— 3D 球体星海抽奖
![大屏展示舞台 - 3D 球体星海抽奖](docs/screenshots/stage-sphere.png)
- **沉浸式 3D 星河抽奖**：基于 Three.js + GSAP 渲染的 3D 嘉宾铭牌星海，支持一键切换「3D 星河球体 / 幸运大转盘」双模式，中奖时刻触发镜头推近与玫瑰金礼花动效。
- **实时状态 HUD 与扫码浮层**：顶栏实时显示已入池人数、WS 在线人数、当前抽取奖项及背景音乐/音效开关；右下角内置离线矢量二维码，支持一键展开或收起。
- **双屏一键投放**：桌面端可自动识别 HDMI/LED 扩展屏，按 Retina/混合 DPI 逻辑坐标无边框全屏投放。

### 2. 大屏互动舞台（`/#/stage`）—— 六大暖场互动游戏
![大屏互动游戏 - 红蓝阵营大拔河](docs/screenshots/stage-game.png)
- **内置 6 款千人级互动游戏**：一站到底、红蓝大拔河、星光弹幕墙 & 天降福袋雨、疯狂数钞票、心有灵犀多数派、马赛克大揭秘。
- **实时竞技联动权重**：全员手机高频交互通过服务端纯内存聚合，大屏 `15Hz` 丝滑驱动拉锯进度条与 TOP 5 猛将榜；获胜阵营可自动获得下一轮抽奖双倍权重。

### 3. 导播主控台（`/#/console`）—— 奖项、开奖与实时监看
![导播主控台 - 奖项管理与开奖核销](docs/screenshots/console-raffle.png)
- **广播级三栏控场布局**：左侧为模块导航与场次状态；中间集中完成阶梯奖项增删改、定向分组/阳光普照/在线过滤配置、真随机开奖与「缺席作废并补抽」；右侧为 PGM 副屏监看与最新中奖核销码实时流。
- **物理组网自动体检**：顶部自动识别本机有线/无线网卡，当大型会场使用 `/24` 子网（最多 254 IP）低于预期人数时主动弹出 `/22` 扩容预警。

### 4. 自定义工作室与运维中心（`/#/console`）—— 零代码换装与自动更新
![导播主控台 - 品牌视觉与音画自定义工作室](docs/screenshots/console-studio.png)
- **全维度本地离线定制**：支持直接上传企业 Logo、大屏背景图（带遮罩透明度调节）、自定义主色调、欢迎语与引导文案、三轨自定义音频（BGM / 开奖礼花 / 提示音）以及本场自定义敏感词库，保存后毫秒级热同步至大屏与全场手机。
- **内置运维工具箱**：同一面板集成三套视觉皮肤切换、已上传媒体清理、千人协程压测器、4-Sheet Excel 全景复盘导出以及 Tauri 签名自动更新检查。

### 5. 手机参与端（`/#/m`）—— `<120KB` 极速离线 H5 遥控器
<p align="center">
  <img src="docs/screenshots/mobile-play.png" alt="手机参与端 - 扫码入池与拔河互动遥控器" width="320" />
</p>

- **千人并发 1 秒极速开屏**：完全剥离 Three.js / GSAP 等大屏重型依赖，首屏总 JS Gzip 严格控制在 `~81 KB (< 120 KB)`，零外部字体与 CDN 依赖。
- **随大屏自动切换交互形态**：展示个人专属幸运号、分组、抽奖权重与实时在线状态；互动阶段自动切换为答题卡、200ms 削峰拔河/数钞票触控区或实时弹幕输入框；中奖后立即弹出带动态毫秒防伪时钟的专属核销凭证。

---

## 二、核心特性

### 1. 三端离线零云端架构
- **导播主控台（`/#/console`）**：仅允许主机本机操作（随机内存握手密钥换取同源 `HttpOnly Cookie`），统一调度奖项池、人员审核、互动游戏、大屏投放与灾备快照。
- **大屏展示舞台（`/#/stage`）**：支持 Tauri 一键识别 HDMI/LED 扩展屏并按 Retina/混合 DPI 逻辑坐标无边框全屏投放；内置 3D 球体星海抽奖与多款互动大屏动效。
- **手机参与端（`/#/m`）**：全静态离线 H5，零外部字体/CDN 依赖，参与者扫码即入场、参与游戏、查验中奖核销凭证。

### 2. 千人级 5 项并发优化
1. **SQLite WAL 异步连接池**：启用 `WAL` 日志模式与并发读优化，杜绝读写互锁。
2. **纯内存高频游戏引擎**：答题、200ms 拔河增量分、弹幕与福袋扣减均在单进程事件循环内无锁原子完成，避免高频期磁盘 I/O 争用。
3. **非对称节流广播（Asymmetric Broadcast Hub）**：约 `15Hz`（66ms）向大屏同步舞台帧，约 `1Hz` 向全量在线手机广播 `<64B` 极简进度帧，保护 Wi-Fi 空口带宽。
4. **离线首屏 `<120KB` 传输预算**：FastAPI 内置 GZip 压缩 + 前端严格分包与体积门禁测试，千人同时扫码 1 秒内完成首屏加载。
5. **系统文件描述符自举与防刷限流**：启动自动尝试拉升进程 FD 上限至 `65535`，并对报名接口启用滑动窗口限流。

### 3. 6 款暖场互动游戏
- **一站到底**：全员知识答题淘汰赛，实时统计存活席位与答对分布。
- **红蓝大拔河**：全员阵营分组，手机高频点击经 200ms 聚合上报驱动大屏拔河对抗。
- **星光弹幕墙 & 天降福袋雨**：内置敏感词过滤与大屏弹幕定格抽奖，叠加 O(1) 内存配额抢福袋。
- **疯狂数钞票**：支持预选赛全员冲榜与决赛名单阶梯竞速。
- **心有灵犀多数派**：全场群体投票，揭晓多数派阵营与特立独行少数派。
- **马赛克大揭秘**：限时逐步去马赛克抢答，速度越快得分越高。

### 4. 门店防刷核销闭环
- 每位中奖者生成唯一核销码与凭证状态，支持导播台/核销端扫码或输码核销，防重复领取、防伪造截图，全流程可审计。

### 5. 3 套 Stitch 级盛典视觉皮肤
1. **绛红丝绒·摩登晚宴风**（Crimson Velvet & Rose Champagne，默认）
2. **暗夜极光·赛博盛典**（Midnight Aurora）
3. **液态钛银·空间玻璃**（Liquid Titanium Glass）

### 6. 离线分轨音效、千人协程压测器与全景 Excel 复盘导出
- **离线分轨音效**：内置 Web Audio 合成与离线音频调度，无网络也能触发开奖鼓点、倒计时与欢呼音效。
- **千人协程压测器**：导播台一键发起本机异步协程压测，演练前即可实测大屏帧率、广播延迟与吞吐表现。
- **全景 Excel 复盘导出**：活动结束后一键导出包含参与者名单、中奖明细、核销记录与互动成绩的多表复盘报表。

---

## 三、极速启动与测试命令

### 环境准备
- Python `>= 3.10`（项目根目录创建 `.venv` 并安装 `backend/requirements.txt`）
- Node.js `>= 20` 与 `pnpm`
- Rust 工具链与 Tauri v2 CLI（桌面容器打包时使用）

### 1. 单端口托管模式（推荐现场演练）
前端构建后直接由 FastAPI `8765` 端口统一托管三端页面与接口：

```bash
# 构建离线前端产物
cd frontend && pnpm build

# 启动 FastAPI 单端口服务（自动托管 frontend/dist）
cd ../backend && ../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765
```

访问地址：
- 导播主控台：`http://127.0.0.1:8765/#/console`
- 大屏展示舞台：`http://127.0.0.1:8765/#/stage`
- 手机参与端：`http://<主机局域网IP>:8765/#/m`

### 2. 前后端热重载模式（日常研发）
分别在两个终端运行：

```bash
# 终端 1：启动 FastAPI 后端（8765）
cd backend && ../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765 --reload

# 终端 2：启动 Vite 前端开发服务器（5173，自动代理至 8765）
cd frontend && pnpm dev
```

### 3. 全栈测试命令

```bash
# 后端全量测试
cd backend && ../.venv/bin/pytest -v

# 前端类型检查、生产构建与 <120KB 体积门禁测试
cd frontend && pnpm build && pnpm test

# Tauri 桌面容器编译检查
cd src-tauri && cargo check && cargo check --release
```

### 4. Tauri v2 桌面容器与 PyInstaller 边车打包
`src-tauri/src/lib.rs` 内置 **生产打包优先 + 研发源码回退** 双模式边车启动器：
- 若检测到可执行文件同目录或 `src-tauri/binaries/` 存在 `lan-raffle-backend`（Windows 为 `lan-raffle-backend.exe`），则直接启动该单文件二进制并注入 `HOST_ADMIN_TOKEN`、`LAN_RAFFLE_PORT=8765` 与 `LAN_RAFFLE_FRONTEND_DIST`。
- 未打包时自动回退至项目 `.venv` Python 启动 `uvicorn`。

```bash
# 单独打包 PyInstaller 单文件 Sidecar（需在 .venv 中安装 pyinstaller）
./scripts/build-sidecar.sh

# 一键串行验收并打包（前端构建测试 -> 后端 pytest -> Sidecar 打包 -> Tauri Release 检查）
./scripts/build-release.sh
```

---

## 四、500~1,000 人大型会场物理组网硬性清单

软件层已针对千人并发做好极致优化，但大型会场的无线网络瓶颈通常出在物理组网环节。**正式活动前必须逐项核对以下 3 条硬性红线**：

| 检查项 | 硬性要求 | 风险与原因说明 |
| :--- | :--- | :--- |
| **1. 主机有线直连** | 抽奖主控主机 **必须通过千兆网线直连** 现场核心交换机/主路由器，严禁通过 Wi-Fi 接入。 | 无线半双工冲突会导致千人上行包与主机下行广播相互抢占信道，引发大屏卡顿与全员断连。 |
| **2. DHCP `/22` 子网掩码** | 现场路由器/DHCP 服务器子网掩码 **必须配置为 `255.255.252.0`（`/22`）**，地址池预留至少 1,000 个可用 IP，租期设为 2~4 小时。 | 家用或默认 `/24`（`255.255.255.0`）仅提供 254 个可用 IP，会场超过 250 台手机后新入场嘉宾将无法获取 IP、根本连不上 Wi-Fi。 |
| **3. 企业级多 AP 部署** | 按 **单台企业级双频 AP 承载 ≤ 80~100 并发终端** 规划数量（1,000 人建议 10~12 台 AP），优先引导至 **5GHz** 频段、交错规划不重叠信道，并确保 AP 间放通至抽奖主机的局域网互通（勿对主机 IP 开启 AP 隔离）。 | 普通家用路由器或单台 AP 在 100+ 并发 WebSocket 连接下极易出现 NAT 表满、空口拥塞与频繁掉线。 |

> **现场演练建议**：正式开场前至少提前 2 小时完成网线直连与 `/22` 地址池核验，并在导播主控台运行内置「千人协程压测器」确认主机 CPU/内存与大屏渲染帧率均处于健康区间。

---

## 五、自动更新与 GitHub Actions 多平台打包发布

本应用集成 **Tauri v2 原生签名自动更新（`tauri-plugin-updater`）** 与 **GitHub Actions 全自动多平台打包发布流水线**（覆盖 macOS Apple Silicon、macOS Intel 与 Windows x64）。

### 1. 自动更新机制（离线现场零干扰）
- **启动静默检查**：桌面端启动 4 秒后在后台低优先级检查 GitHub Releases 最新版本；在纯离线局域网环境下自动静默忽略，**绝不弹窗、绝不阻塞现场启动与抽奖**。
- **导播台一键升级**：在导播台「运维与设置 -> 软件版本与自动更新」中可随时手动检查更新、查看版本说明与下载进度条，并一键下载签名更新包、优雅释放 Python 边车后自动重启。

### 2. 首次配置签名私钥（GitHub Secrets）
在 GitHub 仓库 `Settings -> Secrets and variables -> Actions -> New repository secret` 中添加：
- `TAURI_SIGNING_PRIVATE_KEY`：粘贴本机 `~/.tauri/lan-raffle.key` 的完整内容（切勿提交至代码仓库）。
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：若生成私钥时设置了密码则填写，无密码可留空或不配置。

### 3. 一键发版流程
1. 同步更新 `src-tauri/tauri.conf.json`、`src-tauri/Cargo.toml` 与 `frontend/package.json` 中的版本号（例如 `1.0.1`）。
2. 提交并推送版本 Tag，即可自动触发 `.github/workflows/release.yml` 完成全量测试、三端 Sidecar 编译、安装包签名、生成 `latest.json` 并发布至 GitHub Releases：

```bash
git tag v1.0.1
git push origin main --tags
```

也可以在 GitHub 仓库的 **Actions -> 构建与发布桌面端（Release）-> Run workflow** 中手动触发构建发布。
