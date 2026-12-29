# 本地开发、Sidecar 编译与自动发版

本文档面向希望参与二次开发、深度定制新互动游戏或构建自有品牌桌面安装包的工程开发者。

---

## 技术栈全景

| 层级 | 技术选型 | 关键职责 |
| :--- | :--- | :--- |
| **桌面容器** | Tauri v2（Rust） | 跨平台系统托盘/双屏逻辑坐标投放、Python 边车生命周期托管、签名自动更新（`tauri-plugin-updater`） |
| **前端应用** | React 19 + TypeScript + Vite + Three.js + GSAP | 三端物理分包 SPA（`#/console`、`#/stage`、`#/m`），手机端严格 `<120KB` 传输门禁 |
| **本地服务端** | Python 3.10+ + FastAPI + SQLAlchemy Async + SQLite WAL | 权威真随机开奖、非对称 WS 广播中枢、纯内存游戏引擎、本地离线媒体与 Excel 复盘导出 |
| **边车打包** | PyInstaller `--onefile` | 将 FastAPI 后端及其全部 Python 依赖冻结为单文件二进制 `lan-raffle-backend-<target>` |

---

## 1. 日常研发：前后端热重载模式

分别在两个终端窗口启动后端与 Vite 开发服务器（Vite 已配置自动代理 `/api`、`/ws`、`/media` 至 `127.0.0.1:8765`）：

```bash
# 终端 1：启动 FastAPI 后端（8765，开启热重载）
cd backend
HOST_ADMIN_TOKEN=dev-token ../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765 --reload

# 终端 2：启动 Vite 前端开发服务器（5173）
cd frontend
pnpm dev
```

开发访问地址：
- 导播主控台：`http://127.0.0.1:5173/#/console`
- 大屏展示舞台：`http://127.0.0.1:5173/#/stage`
- 手机参与端：`http://127.0.0.1:5173/#/m`

---

## 2. 全栈质量门禁与测试命令

在提交代码或发版前，建议依次跑通以下三层自动化验收：

```bash
# 1. 后端全量单元测试、并发压测与安全回归
cd backend && ../.venv/bin/pytest -v

# 2. 前端 TypeScript 校验、生产打包与手机端 <120KB 体积门禁单测
cd frontend && pnpm build && pnpm test

# 3. Tauri v2 Rust 容器编译检查
cd src-tauri && cargo check && cargo check --release
```

---

## 3. PyInstaller 单文件边车与桌面端打包

`src-tauri/src/lib.rs` 内置 **生产打包优先 + 研发源码回退** 双模式边车启动器：
- 若检测到同级或 `src-tauri/binaries/` 下存在 `lan-raffle-backend`（Windows 为 `.exe`），直接拉起该独立二进制并注入随机生成的 `HOST_ADMIN_TOKEN`、`LAN_RAFFLE_PORT=8765` 与 `LAN_RAFFLE_FRONTEND_DIST`；
- 本地开发尚未编译边车时，自动回退调用项目 `.venv` 中的 Python 启动 `uvicorn`。

项目已内置一键脚本：

```bash
# 单独编译本机架构的 Python Sidecar 二进制
./scripts/build-sidecar.sh

# 一键串行验收并完成 Release 级构建校验
./scripts/build-release.sh
```

---

## 4. GitHub Actions 多平台全自动打包发布

仓库根目录的 `.github/workflows/release.yml` 已完整配置三平台（macOS Apple Silicon `aarch64`、macOS Intel `x86_64`、Windows `x64`）全自动测试、PyInstaller Sidecar 冻结、Tauri 安装包签名与 GitHub Releases 发布流水线。

### 首次配置签名私钥（GitHub Secrets）
在 GitHub 仓库 `Settings -> Secrets and variables -> Actions -> New repository secret` 中配置：
- `TAURI_SIGNING_PRIVATE_KEY`：本机生成的 Tauri 签名私钥完整内容（严禁提交至代码仓库）；
- `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：若生成私钥时设置了密码则填写，无密码可留空。

### 触发正式发版
1. 同步更新以下三处版本号（例如更新为 `1.0.1`）：
   - `src-tauri/tauri.conf.json`
   - `src-tauri/Cargo.toml`
   - `frontend/package.json`
2. 提交变更并推送 `v*` 标签，即可自动触发全平台构建并生成带签名校验的 `latest.json`：

```bash
git tag v1.0.1
git push origin main --tags
```

也可以在 GitHub 仓库的 **Actions -> 构建与发布桌面端（Release）-> Run workflow** 中手动触发（支持先创建为草稿 Draft Release 进行核验）。

---

## 5. 官网自定义域名（`raffle.ggbbx.cn`）与更新加速（`dl-raffle.ggbbx.cn`）部署

本项目与 [cloudflare-worker/README.md](https://github.com/rangang/lan-raffle/blob/main/cloudflare-worker/README.md) 保持一致的双二级域名架构：

### 1. 官网自定义域名：`raffle.ggbbx.cn`（GitHub Pages + Cloudflare DNS）
仓库已内置 `website/docs/public/CNAME`（内容为 `raffle.ggbbx.cn`）且 VitePress 已配置 `base: '/'`：
1. **在 Cloudflare 添加 DNS 记录**：
   - **Type**：`CNAME`
   - **Name**：`raffle`
   - **Target**：`rangang.github.io`
   - **Proxy status**：首次申请 HTTPS 证书时先选 **仅 DNS（灰云）**；待 GitHub Pages 勾选 `Enforce HTTPS` 生效后，可按需切回小黄云代理（此时 Cloudflare `SSL/TLS` 请设为 **Full (strict)**，切勿选 Flexible）。
2. **在 GitHub 仓库开启 Pages**：
   - 打开 `https://github.com/rangang/lan-raffle/settings/pages`；
   - `Build and deployment -> Source` 选择 **GitHub Actions**；
   - 在 `Custom domain` 填入 `raffle.ggbbx.cn` 并勾选 **Enforce HTTPS**。

### 2. 自动更新与国内加速下载域名：`dl-raffle.ggbbx.cn`（Cloudflare Worker）
1. 登录 Cloudflare Dashboard -> **Workers & Pages -> Create -> Create Worker**，命名为 `lan-raffle-updater-proxy`；
2. 将仓库中的 `cloudflare-worker/updater-proxy.js` 完整粘贴并点击 **Deploy**（仅白名单代理 `rangang/lan-raffle` Releases 资产，防盗刷）；
3. 进入该 Worker 的 **Settings -> Domains & Routes -> Add -> Custom Domain**，绑定 `dl-raffle.ggbbx.cn`；
4. 验证接口生效：
   - 健康检查：`https://dl-raffle.ggbbx.cn/health`
   - Tauri 更新清单：`https://dl-raffle.ggbbx.cn/latest.json`
   - 官网下载资产清单：`https://dl-raffle.ggbbx.cn/release-assets.json`
