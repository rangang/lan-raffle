# 5 分钟快速上手与安装

本指南带你用最短时间在现场笔记本上跑起三端系统，并完成一次完整的扫码入场、大屏抽奖与手机核销闭环。

---

## 方式一：直接安装桌面端（推荐现场使用）

前往 [下载中心](/download)（支持 `dl-raffle.ggbbx.cn` 国内加速直连）或 [GitHub Releases](https://github.com/rangang/lan-raffle/releases) 下载对应系统的桌面安装包：

- **macOS（Apple Silicon M1–M4）**：下载 `*_aarch64.dmg`，拖入「应用程序」后打开。
- **macOS（Intel 芯片）**：下载 `*_x64.dmg`，拖入「应用程序」后打开。
- **Windows（64 位）**：下载 `*_x64-setup.exe` 或 `*_x64_en-US.msi` 完成安装。

::: tip 免配置一体化边车
桌面安装包已将前端静态页面与 Python FastAPI 独立二进制边车（Sidecar）完整打包在内，**无需在现场电脑上安装 Python、Node.js 或任何运行库**。启动桌面应用后将自动完成本机随机密钥握手，直接进入导播主控台。
:::

---

## 方式二：从源码单端口托管运行（适合开发者演练）

若你从 Git 仓库源码启动，仅需准备 `Python >= 3.10`、`Node.js >= 20` 与 `pnpm`：

```bash
# 1. 克隆仓库
git clone https://github.com/rangang/lan-raffle.git
cd lan-raffle

# 2. 创建 Python 虚拟环境并安装后端依赖
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt

# 3. 构建离线前端静态产物（自动校验手机端 <120KB 预算）
cd frontend
pnpm install
pnpm build
pnpm test

# 4. 启动 FastAPI 单端口服务（设置本机导播握手令牌）
cd ../backend
HOST_ADMIN_TOKEN=my-gala-secret-2026 ../.venv/bin/uvicorn app.main:app --host 0.0.0.0 --port 8765
```

服务启动后，在主控电脑浏览器中打开以下地址：

- **导播主控台**：`http://127.0.0.1:8765/#/console`（首次打开输入上面的 `HOST_ADMIN_TOKEN` 换取安全 `HttpOnly Cookie`）
- **大屏展示舞台**：`http://127.0.0.1:8765/#/stage`
- **手机参与端**：`http://<主机局域网IP>:8765/#/m`（观众直接扫描大屏右下角二维码即可）

---

## 现场开场 5 步走

### 第 1 步：确认网卡与投放扩展大屏
进入导播主控台后，查看顶部网络状态栏：
1. 若主机同时连了网线和 Wi-Fi，优先在下拉框选择 **有线网卡（千兆网线）** IP，确保大屏二维码指向有线局域网地址。
2. 确认没有出现 `/24` 子网容量红线预警（若现场超过 250 人，请务必查阅 [千人会场物理组网清单](/ops/venue-networking)）。
3. 点击右上角 **「一键投放扩展屏大屏」**，将 3D 星河舞台无边框全屏投放至外接 HDMI / LED 大屏。

![导播台实拍：顶部网卡选择、子网诊断与一键投放扩展屏](/screenshots/console-raffle.png)
<p class="shot-caption">实拍：顶部状态栏实时显示网卡 IP、在线人数与「一键投放扩展屏大屏」按钮</p>

### 第 2 步：导入名单或开启扫码入池
切至左侧 **「双池名单与审核」**：
- 支持批量导入 `.xlsx` / `.csv` 企业员工白名单；
- 也可将入池模式设为「免审直接入池」或「人工审核入池」，并按需设置 4 位入场 PIN 口令。

### 第 3 步：观众手机扫码 1 秒入池
现场嘉宾连接会场 Wi-Fi 后，使用手机自带相机或微信扫描大屏右下角二维码，输入姓名、部门即可入池，名字立刻汇聚到 3D 星河球体中。

![手机参与端实拍：免安装扫码入场页](/screenshots/mobile-join.png)
<p class="shot-caption">实拍：观众手机扫码即开，无需安装 App、无需登录外网账号</p>

### 第 4 步：暖场互动 + 阶梯真随机开奖
- 活动开场前或抽奖间隙，在 **「互动游戏切场」** 中启动红蓝拔河、一站到底或天降福袋雨拉满现场气氛；
- 回到 **「奖项与开奖」**，点击对应奖项的 **「立即开奖」**，大屏即刻绽放礼花并揭晓脱敏中奖名单。

### 第 5 步：凭 6 位动态码核销发奖 & 导出复盘
中奖嘉宾手机自动收到带有 **6 位动态防伪核销码** 的电子凭证，前往领奖台由工作人员在 **「核销与断电快照」** 中核销发奖；活动结束后在 **「主题·压测与复盘」** 一键导出多表 Excel 复盘报表。
