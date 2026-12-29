# 自动更新与国内加速下载部署指南（Cloudflare Workers + GitHub Releases）

本目录提供用于国内加速 **星河盛典 · 局域网互动抽奖现场系统（`rangang/lan-raffle`）** 自动更新检查与安装包下载的 Cloudflare Worker 脚本，仅白名单放行本仓库 Releases 资产，避免被外部盗刷。

---

## 一、配置 GitHub 仓库签名私钥（Secrets）

公钥已内置于 `src-tauri/tauri.conf.json`，请确保本机私钥已配置到 GitHub Actions Secrets（切勿提交到仓库）：

1. 打开 `https://github.com/rangang/lan-raffle/settings/secrets/actions`
2. 添加以下 Secrets：
   - `TAURI_SIGNING_PRIVATE_KEY`：粘贴本机 `~/.tauri/lan-raffle.key` 完整内容；
   - `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`：若生成私钥时设置了密码则填写，无密码可不配置。

---

## 二、部署 Cloudflare Worker 并绑定 `dl-raffle.ggbbx.cn`

1. 登录 [Cloudflare 控制台](https://dash.cloudflare.com/)，确认主域名 `ggbbx.cn` 已托管在 Cloudflare DNS。
2. 左侧进入 **Workers & Pages -> Create -> Create Worker**，命名为 `lan-raffle-updater-proxy`，点击部署。
3. 点击 **Edit code**，将本目录下的 `updater-proxy.js` 完整粘贴进去并点击 **Deploy**。
4. 进入该 Worker 的 **Settings -> Domains & Routes -> Add -> Custom Domain**：
   - 输入 `dl-raffle.ggbbx.cn` 并确认，Cloudflare 会自动创建解析记录并签发 HTTPS 证书（约 1 分钟生效）。

---

## 三、在 Cloudflare DNS 绑定官网二级域名 `raffle.ggbbx.cn`

官网静态文件由本仓库 `.github/workflows/deploy-docs.yml` 自动部署到 GitHub Pages，且 `website/docs/public/CNAME` 已预置 `raffle.ggbbx.cn`：

1. 在 Cloudflare `ggbbx.cn` 的 **DNS -> Records** 中添加一条 CNAME 记录：
   - **Type**：`CNAME`
   - **Name**：`raffle`
   - **Target**：`rangang.github.io`
   - **Proxy status**：首次申请 GitHub Pages HTTPS 证书时先选 **仅 DNS（灰云）**；证书生效后再按需切回小黄云（此时 Cloudflare `SSL/TLS` 请选 **Full (strict)**）。
2. 在 GitHub 仓库打开 `https://github.com/rangang/lan-raffle/settings/pages`：
   - **Source** 选择 `GitHub Actions`；
   - **Custom domain** 填入 `raffle.ggbbx.cn` 并勾选 `Enforce HTTPS`。

---

## 四、验证是否生效

推送版本 Tag（如 `git tag v1.0.1 && git push origin main --tags`）并等待 Release 流水线完成后，访问以下地址校验：

- **健康检查**：`https://dl-raffle.ggbbx.cn/health`
- **Tauri 更新清单**：`https://dl-raffle.ggbbx.cn/latest.json`（确认各平台 `url` 已自动改写为 `https://dl-raffle.ggbbx.cn/releases/download/...`）
- **官网下载资产清单**：`https://dl-raffle.ggbbx.cn/release-assets.json`
- **官方网站**：`https://raffle.ggbbx.cn/`

> 即使未来加速域名临时不可用，客户端（`tauri.conf.json` 与 `use-app-updater.ts`）和官网下载页都会自动静默降级直连 `https://github.com/rangang/lan-raffle/releases`。
