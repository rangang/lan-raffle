# 下载桌面端（macOS / Windows）

**星河盛典 · 局域网互动抽奖现场系统** 通过 GitHub Actions 自动化流水线发布经数字签名的原生桌面安装包，**内置 Python FastAPI 独立边车与离线前端资源，双击安装即可在无外网环境下运行**。

<DownloadLinks />

---

## 下载通道说明

- **⚡ 国内加速下载**：通过本项目专属 Cloudflare Worker 通道（`https://dl-raffle.ggbbx.cn`）白名单代理分发 `rangang/lan-raffle` 官方 GitHub Releases 原始构建产物，文件哈希与官方发布完全一致且支持断点续传。
- **GitHub 直连**：直接从 [https://github.com/rangang/lan-raffle/releases](https://github.com/rangang/lan-raffle/releases) 拉取。

::: tip 首次打开安全提示说明
- **macOS**：若系统提示“无法验证开发者”，请在 `系统设置 -> 隐私与安全性` 底部点击 **「仍要打开」**，或对 `.app` 右键选择「打开」，也可以在终端执行：
  ```bash
  xattr -cr /Applications/局域网互动抽奖现场系统.app
  ```
- **Windows**：若 SmartScreen 弹出提示，点击「更多信息 -> 仍要运行」；首次启动如弹出 Windows 防火墙提示，请务必放行 **专用网络与公用网络** 访问，以确保局域网内手机可正常扫码连接 `8765` 端口。
:::

---

## 内置离线安全双线路自动更新

本应用集成 **Tauri v2 原生签名自动更新（`tauri-plugin-updater`）**，已配置 **国内加速优先（`https://dl-raffle.ggbbx.cn/latest.json`）+ GitHub 官方直连降级** 双端点：

![导播主控台实拍：软件版本与自动更新面板](/screenshots/console-themes-bench.png)
<p class="shot-caption">实拍：在导播台「主题·压测与复盘」最底部可随时手动检查更新与查看当前版本</p>

1. **纯离线会场零干扰**：应用启动 4 秒后在后台静默检查更新；若当前主机处于无外网的纯局域网演出环境，检测失败会自动静默忽略，**绝不弹窗、绝不中断开奖**。
2. **联网一键无缝升级**：日常彩排或主机联网时，导播台侧边栏会自动浮现新版本徽标；进入 **「主题 · 压测与复盘 -> 7. 软件版本与自动更新」**，即可查看版本日志、实时下载进度条，一键下载签名更新包、优雅释放 Python 边车后自动重启完成升级。

---

## 最低硬件建议

| 会场规模 | 推荐主控主机配置 | 组网要求 |
| :--- | :--- | :--- |
| **≤ 200 人**（团建 / 门店 / 沙龙） | 任意 8GB 内存以上双核笔记本 | 千兆网线直连单台双频企业/高端路由器即可 |
| **500~1,000 人**（大型企业年会 / 峰会） | 16GB 内存以上现代笔记本（Apple Silicon 或 Intel i5/i7 及以上） | 必须满足 [千人会场物理组网 3 条硬性红线](/ops/venue-networking) |
