# 星河盛典 · 局域网互动抽奖现场系统 官网与在线文档站设计文档

- **日期**：2026-12-28
- **适用仓库**：`rangang/lan-raffle`（当前版本 `v1.0.0`，官网 `raffle.ggbbx.cn`，加速更新 `dl-raffle.ggbbx.cn`）
- **目标形态**：独立 `website/` 目录下的 VitePress 产品官网 + 全量图文在线文档站 + GitHub Pages 自动部署

---

## 1. 架构与目录规划

为保证主应用 `frontend/` 的 `<120KB` 手机端首屏体积门禁及 `docs/superpowers/` 研发设计文档不受干扰，官网文档站独立位于仓库根目录 `website/`：

```text
website/
├── package.json
├── docs/
│   ├── .vitepress/
│   │   ├── config.ts                  # VitePress 站点配置（中文导航、侧边栏、本地全文搜索、base: / 适配自定义域名）
│   │   └── theme/
│   │       ├── index.ts               # 主题入口（注册自定义组件与全局灯箱交互）
│   │       ├── custom.css             # 「绛红丝绒 · 摩登晚宴风」品牌视觉变量与排版样式
│   │       └── components/
│   │           ├── HomeShowcase.vue   # 官网首页交互式主视觉、三端实景展厅、三套皮肤实景切换、6款游戏与千人指标区
│   │           └── ImageLightbox.vue  # 文档内截图点击高清放大灯箱
│   ├── public/
│   │   ├── logo.png                   # 复用自 src-tauri/icons/128x128@2x.png
│   │   └── screenshots/               # 全套真实页面实拍图（PNG）
│   ├── index.md                       # 官网落地页入口
│   ├── download.md                    # 全平台安装包下载与自动更新说明
│   ├── guide/
│   │   ├── what-is-lan-raffle.md      # 产品简介与三端离线架构
│   │   ├── getting-started.md         # 5 分钟快速上手与单端口/桌面端启动
│   │   ├── console-guide.md           # 导播主控台完全操作手册
│   │   ├── stage-guide.md             # 大屏展示舞台、3D 星球/大转盘与扩展屏投放
│   │   ├── mobile-and-redemption.md   # 手机扫码参与与门店防刷核销闭环
│   │   └── custom-studio.md           # 品牌视觉、三轨音效、敏感词与三套盛典皮肤
│   ├── games/
│   │   └── interactive-games.md       # 6 款暖场互动游戏规则与切场实战
│   └── ops/
│       ├── venue-networking.md        # 500~1,000 人大型会场物理组网硬性清单
│       ├── stress-test-and-export.md  # 千人协程压测、断电秒级快照与全景 Excel 复盘
│       ├── development-and-release.md # 本地开发、Sidecar 编译与 GitHub Actions 发版
│       └── faq.md                     # 现场高频问题排查手册
```

---

## 2. 视觉设计与交互体验

- **配色延续本体产品**：主品牌色 `#e8a898`（玫瑰香槟金）、强调红 `#c81d4e`（绛红丝绒）、暗色背景 `#12070a` / `#1b0b10`、浅色模式下提供柔和暖白 `#fffaf8` 对应色阶，确保浅/深色模式对比度均满足 WCAG AA 标准。
- **官网首页模块**：
  1. **盛典 Hero 首屏**：左侧定位标题、核心特性徽章与 CTA（快速上手、下载桌面端 v1.0.0、GitHub 源码）；右侧采用实拍的 **3D 星河球体大屏 + 手机参与端叠加实景框**。
  2. **三端协同实景展厅**：交互式 Tab 切换「导播主控台」「大屏展示舞台」「手机参与端」，展示对应模块高分辨率真实截图与核心能力要点。
  3. **三套盛典皮肤实景切换**：实时切换预览「绛红丝绒」「暗夜极光」「液态钛银」真实渲染的大屏页面图。
  4. **6 款暖场互动游戏卡片**：结合真实大屏与手机端截图说明互动流程。
  5. **千人并发 5 大硬核指标 + 下载与组网红线入口**。
- **文档内图片灯箱**：文档中任意真实截图点击即可弹出全屏高清大图查看细节（支持 ESC 关闭与标题显示）。

---

## 3. 真实页面截图清单与采集策略

- 使用独立的临时 SQLite 数据库启动本地 FastAPI 后端（托管已构建的 `frontend/dist`），绝不修改仓库中现有 `backend/data/lan_raffle.db`。
- 复用已有的 5 张高质量截图，并自动化补截其余 10 张关键场景（共 15 张实拍图），统一存放于 `website/docs/public/screenshots/` 并同步至 `docs/screenshots/`：
  1. `stage-sphere.png`（复用）：大屏 · 3D 星河球体（绛红丝绒）
  2. `stage-game.png`（复用）：大屏 · 红蓝阵营大拔河
  3. `console-raffle.png`（复用）：导播台 · 奖项配置、开奖与 PGM 副屏监看
  4. `console-studio.png`（复用）：导播台 · 品牌视觉/图片/音乐自定义中心
  5. `mobile-play.png`（复用）：手机端 · 红蓝拔河蓄力与祝福弹幕
  6. `stage-wheel.png`（实拍）：大屏 · 幸运大转盘模式
  7. `stage-winner.png`（实拍）：大屏 · 中奖荣耀揭晓界面
  8. `stage-theme-aurora.png`（实拍）：大屏 · 暗夜极光皮肤（Midnight Aurora）
  9. `stage-theme-titanium.png`（实拍）：大屏 · 液态钛银皮肤（Liquid Titanium）
  10. `stage-danmaku-bag.png`（实拍）：大屏 · 星光弹幕墙与天降福袋雨
  11. `console-roster.png`（实拍）：导播台 · 双池名单与人工审核
  12. `console-games.png`（实拍）：导播台 · 6 款互动游戏切场控制中心
  13. `console-ops.png`（实拍）：导播台 · 核销控制台、断电快照与压测复盘
  14. `mobile-join.png`（实拍）：手机端 · 扫码入场登记页
  15. `mobile-ticket.png`（实拍）：手机端 · 中奖电子核销凭证卡片

---

## 4. 自动化部署与验证标准

- **GitHub Pages 工作流**：新增 `.github/workflows/deploy-docs.yml`，配置 `pages: write` 与 `id-token: write` 权限，在推送 `main` 分支（涉及 `website/**` 或 workflow 变更）及手动 `workflow_dispatch` 时自动执行 `pnpm --dir website build` 并部署 `website/docs/.vitepress/dist`。
- **仓库 README 联动**：在根 `README.md` 顶部加入官网文档站链接与核心实景截图画廊，方便 GitHub 访客第一眼直达官网。
- **验收标准**：
  1. 所有 15 张截图文件真实有效，人工目检视觉内容正确、无报错与黑屏；
  2. `pnpm --dir website build` 零报错、零死链通过；
  3. 在真实浏览器中验证官网首页、Tab 交互、皮肤切换、文档内灯箱及移动端布局渲染正常。
