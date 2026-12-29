<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

type ShowcaseRole = 'console' | 'stage' | 'mobile'
type ThemeSkinKey = 'crimson' | 'aurora' | 'liquid'

interface ScreenshotSlide {
  id: string
  label: string
  title: string
  desc: string
  image: string
  highlights: string[]
  docLink: string
  docLabel: string
}

const activeRole = ref<ShowcaseRole>('stage')
const activeConsoleIndex = ref(0)
const activeStageIndex = ref(0)
const activeSkin = ref<ThemeSkinKey>('crimson')

const stageSlides: ScreenshotSlide[] = [
  {
    id: 'sphere',
    label: '3D 星河球体',
    title: 'Three.js 3D 星河名片球体舞台',
    desc: '全员姓名与幸运编号汇聚为 3D 环绕星海，大屏端按需懒加载渲染，一键投放 HDMI / LED 扩展屏无边框全屏展示。',
    image: '/screenshots/stage-sphere.png',
    highlights: [
      '支持 500~1,000 名嘉宾流畅环绕，Retina / 混合 DPI 自动适配',
      '大屏独立离线分轨音效，开奖礼花、倒计时与氛围脉冲零外网依赖',
      '右下角内置实时局域网扫码卡片，支持主持人一键收起或展开',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看大屏舞台手册',
  },
  {
    id: 'wheel',
    label: '幸运大转盘',
    title: '玫瑰香槟金 · 幸运大转盘模式',
    desc: '除 3D 星球外，可按奖项单独绑定或现场一键切换至「幸运大转盘」，满足门店大促、团建聚会与轻量抽奖的多元视觉需求。',
    image: '/screenshots/stage-wheel.png',
    highlights: [
      '每个奖项可独立配置视觉主题（3D 星球 / 幸运大转盘）',
      '大屏底部支持主持人实时切场并锁定视觉模式，互不干扰',
      '服务端真随机加密算法（secrets）决定结果，前端纯粹忠实演出',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '了解视觉模式切换',
  },
  {
    id: 'winner',
    label: '中奖荣耀揭晓',
    title: '礼花绽放 · 脱敏中奖荣耀特写',
    desc: '服务端开奖毫秒级同步至大屏与中奖者手机：大屏自动对手机号/工号脱敏且隐藏核销码，杜绝台下偷拍冒领。',
    image: '/screenshots/stage-winner.png',
    highlights: [
      '大屏展示姓名、部门与脱敏标识，6 位动态核销码仅定向单播至本人手机',
      '支持缺席一键作废并当场补抽 1 人，自动通知原中奖者与新补抽者',
      '主持人按 ESC 键或点击按钮即可秒速收起中奖特写回到主舞台',
    ],
    docLink: '/guide/mobile-and-redemption',
    docLabel: '查看防刷核销闭环',
  },
  {
    id: 'danmaku',
    label: '弹幕与福袋雨',
    title: '星光祝福弹幕墙 & 天降福袋雨',
    desc: '全场嘉宾扫码发送祝福直上巨幕，内置敏感词实时过滤与 O(1) 原子配额抢福袋，更可一键「定格弹幕抽锦鲤」。',
    image: '/screenshots/stage-danmaku-bag.png',
    highlights: [
      '纯内存事件循环原子扣减福袋配额，千人同秒抢包绝不超发',
      '支持在自定义中心实时配置本场专属敏感词表，自动拦截不雅弹幕',
      '约 15Hz 大屏高帧同步与 1Hz 手机极简同步，守护会场 Wi-Fi 带宽',
    ],
    docLink: '/games/interactive-games',
    docLabel: '探索 6 款暖场游戏',
  },
]

const consoleSlides: ScreenshotSlide[] = [
  {
    id: 'raffle',
    label: '奖项与开奖',
    title: '演播级三栏导播主控台 & PGM 副屏监看',
    desc: '专为活动导播打造：顶部实时诊断会场子网健康度与 `/22` 容量预警，中栏管控阶梯奖项与真随机开奖，右栏实时监看副屏状态与最新中奖记录。',
    image: '/screenshots/console-raffle.png',
    highlights: [
      '仅限本机回环安全握手（随机密钥换取 HttpOnly Cookie），防止局域网越权',
      '支持定向抽取指定部门分组、允许跨奖叠加、仅抽在线手机、仅抽一站到底幸存者',
      '内置桌面端「一键投放扩展屏大屏」，自动识别外接 HDMI / LED 显示器',
    ],
    docLink: '/guide/console-guide',
    docLabel: '阅读导播台完全手册',
  },
  {
    id: 'roster',
    label: '双池名单与审核',
    title: 'Excel 白名单导入 + 现场扫码人工审核双池',
    desc: '支持会前导入 Excel / CSV 员工白名单，同时兼容现场嘉宾扫码入池；提供免审直接入池、人工核验入池与 PIN 口令三重准入策略。',
    image: '/screenshots/console-roster.png',
    highlights: [
      '定高虚拟滚动列表轻松承载千人名单，支持即时编辑权重、阵营或一键踢出',
      '支持手动补录现场特邀嘉宾，审核驳回或踢出时立即断开对应 WebSocket 连接',
      '名单变更自动热同步至内存游戏引擎与大屏 3D 星球名片',
    ],
    docLink: '/guide/console-guide',
    docLabel: '了解名单与权限管理',
  },
  {
    id: 'games',
    label: '互动游戏切场',
    title: '6 款千人暖场互动游戏一键切场中枢',
    desc: '一站到底、红蓝大拔河、星光弹幕与福袋雨、疯狂数钞票、心有灵犀多数派、马赛克大揭秘，导播台统一下发题目、倒计时、揭晓与加权结算。',
    image: '/screenshots/console-games.png',
    highlights: [
      '红蓝拔河吹哨结算后可自动为获胜阵营全员赋予 2× 抽奖权重',
      '马赛克大揭秘支持自定义上传企业产品图或团建照片作为题面',
      '内置防重入操作锁，避免现场手抖连点导致误切状态',
    ],
    docLink: '/games/interactive-games',
    docLabel: '查看 6 款游戏实战攻略',
  },
  {
    id: 'ops',
    label: '核销与断电快照',
    title: '6 位防伪码核销台 + 增量 JSON 断电秒级恢复',
    desc: '领奖台输入或检索 6 位动态核销码即可闭环发奖，防止截图重复冒领；每次开奖与核销自动落盘增量快照，意外断电也能一键回到任意时刻。',
    image: '/screenshots/console-ops.png',
    highlights: [
      '实时展示待核销/已核销进度条，核销瞬间同步刷新中奖者手机凭证状态',
      'SQLite WAL 事务 + 时间戳 JSON 增量快照双重兜底，零数据丢失风险',
      '支持快捷按姓名、幸运编号或 6 位核销码毫秒级检索',
    ],
    docLink: '/ops/stress-test-and-export',
    docLabel: '查看灾备与复盘说明',
  },
]

const themeSkins: Record<
  ThemeSkinKey,
  { name: string; tag: string; desc: string; image: string; swatches: string[] }
> = {
  crimson: {
    name: '绛红丝绒 · 摩登晚宴',
    tag: 'CRIMSON VELVET · 默认盛典',
    desc: '深邃丝绒酒红底色融合玫瑰香槟金微光，专为企业年会、答谢晚宴与奢华庆典打造。',
    image: '/screenshots/stage-sphere.png',
    swatches: ['#14070b', '#c81d4e', '#f3c6b6'],
  },
  aurora: {
    name: '暗夜极光 · 赛博盛典',
    tag: 'MIDNIGHT AURORA · 科技峰会',
    desc: '深空玄黑搭配极光青与电光紫氛围光晕，契合科技发布会、开发者大会与极客嘉年华。',
    image: '/screenshots/stage-theme-aurora.png',
    swatches: ['#090d1a', '#38bdf8', '#a855f7'],
  },
  liquid: {
    name: '液态钛银 · 空间玻璃',
    tag: 'LIQUID TITANIUM · 极简商务',
    desc: '冷冽石墨底色辅以液态银白与冰蓝折射光晕，呈现高阶空间计算美学，适合品牌沙龙与高端商务峰会。',
    image: '/screenshots/stage-theme-titanium.png',
    swatches: ['#0b1015', '#94a3b8', '#e2e8f0'],
  },
}

const sixGames = [
  {
    badge: 'GAME 01',
    name: '一站到底 · 极限淘汰赛',
    desc: '全员知识答题实时淘汰，大屏动态展示存活席位与选项分布，导播台可直接勾选「仅从幸存者中抽取」专属大奖。',
  },
  {
    badge: 'GAME 02',
    name: '红蓝阵营大拔河',
    desc: '嘉宾自动编入红蓝两大阵营，手机高频点击经 200ms 聚合削峰上报驱动巨幕对抗，吹哨后胜方全员享 2× 抽奖权重。',
  },
  {
    badge: 'GAME 03',
    name: '星光弹幕墙 & 天降福袋雨',
    desc: '全员祝福弹幕飞跃大屏，内置动态敏感词过滤与 O(1) 内存配额抢福袋，支持一键「定格弹幕抽锦鲤」。',
  },
  {
    badge: 'GAME 04',
    name: '疯狂数钞票 · 迎财神冲刺',
    desc: '支持全员预选赛冲榜与 TOP N 决赛池阶梯竞速，手机端丝滑滑屏计分，大屏实时角逐手速王榜单。',
  },
  {
    badge: 'GAME 05',
    name: '心有灵犀 · 多数派默契挑战',
    desc: '围绕趣味话题全场投票，揭晓最默契的多数派阵营并点名「特立独行」少数派，瞬间点燃互动笑点。',
  },
  {
    badge: 'GAME 06',
    name: '马赛克大揭秘',
    desc: '支持内置题库或自定义上传品牌/员工照片，限时逐步去马赛克抢答，猜中越快得分越高。',
  },
]

const architectureSpecs = [
  {
    metric: '< 120 KB',
    title: '手机端离线首屏预算',
    desc: '路由级物理分包隔离 Three.js / GSAP，配合 FastAPI 内置 GZip 压缩与 CI 体积门禁测试，千人同扫 1 秒加载完毕。',
  },
  {
    metric: '15Hz / 1Hz',
    title: '非对称节流广播中枢',
    desc: '66ms 高帧率推送大屏舞台动效，1Hz 向全量手机广播 <64B 极简进度帧，保护会场 Wi-Fi 空口不拥塞。',
  },
  {
    metric: 'O(1) 无锁',
    title: '纯内存高频游戏引擎',
    desc: '答题、200ms 拔河聚合、弹幕与福袋配额扣减全在单进程事件循环内完成，高频互动期间零磁盘 I/O 争用。',
  },
  {
    metric: 'SQLite WAL',
    title: '异步读写 + 断电快照',
    desc: '启用 WAL 日志模式杜绝读写互锁，每次关键操作落盘 JSON 增量快照，意外断电可秒级恢复全部中奖与核销进度。',
  },
]

const currentStageSlide = computed(() => stageSlides[activeStageIndex.value])
const currentConsoleSlide = computed(() => consoleSlides[activeConsoleIndex.value])
const currentSkin = computed(() => themeSkins[activeSkin.value])
</script>

<template>
  <div class="gala-home">
    <!-- ==================== 1. HERO 首屏区 ==================== -->
    <section class="hero-section">
      <div class="hero-ambient hero-ambient-left" aria-hidden="true" />
      <div class="hero-ambient hero-ambient-right" aria-hidden="true" />

      <div class="container hero-grid">
        <div class="hero-copy">
          <div class="hero-pill">
            <span class="pill-dot" />
            <span>v1.0.6 正式发布 · 纯本地离线 · 零云端依赖</span>
          </div>

          <h1 class="hero-title">
            <span class="title-gradient">星河抽奖</span>
            <br />
            局域网互动抽奖现场系统
          </h1>

          <p class="hero-subtitle">
            专为企业年会、品牌发布会、门店大促与千人峰会打造。基于
            <strong>Tauri v2 + React 19 + FastAPI + SQLite WAL</strong>，
            一台笔记本主机即可在纯离线局域网内稳定承载 <strong>500~1,000 人</strong>
            同步扫码抽奖、玩转 6 款暖场游戏并完成门店防刷核销闭环。
          </p>

          <div class="hero-actions">
            <a :href="withBase('/guide/getting-started')" class="btn-gala btn-gala-primary">
              5 分钟快速上手
            </a>
            <a :href="withBase('/download')" class="btn-gala btn-gala-secondary">
              下载桌面端 v1.0.6
            </a>
            <a
              href="https://github.com/rangang/lan-raffle"
              target="_blank"
              rel="noreferrer"
              class="btn-gala btn-gala-ghost"
            >
              GitHub 开源仓库 ↗
            </a>
          </div>

          <div class="hero-kpis">
            <div class="kpi-item">
              <span class="kpi-value">500–1,000</span>
              <span class="kpi-label">单机并发承载人数</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">&lt; 120KB</span>
              <span class="kpi-label">手机端离线首屏体积</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">6 款</span>
              <span class="kpi-label">内置千人暖场互动游戏</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">0 云端</span>
              <span class="kpi-label">断外网照常稳定运行</span>
            </div>
          </div>
        </div>

        <div class="hero-visual">
          <div class="stage-mockup-frame">
            <div class="mockup-bar">
              <span class="dot red" />
              <span class="dot amber" />
              <span class="dot green" />
              <span class="mockup-url">HDMI 扩展屏大屏舞台 · /#/stage</span>
            </div>
            <img
              :src="withBase('/screenshots/stage-sphere.png')"
              alt="大屏展示舞台实拍：3D 星河名片球体与局域网扫码卡片"
              data-zoomable
              class="stage-hero-img"
            />
          </div>

          <div class="phone-mockup-float">
            <img
              :src="withBase('/screenshots/mobile-ticket.png')"
              alt="手机参与端实拍：中奖电子凭证与 6 位动态防伪核销码"
              data-zoomable
              class="phone-hero-img"
            />
          </div>
          <p class="visual-hint">提示：页面内所有真实产品截图均可点击放大查看高清细节</p>
        </div>
      </div>
    </section>

    <!-- ==================== 2. 三端协同实景展厅 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">AUTHENTIC INTERFACE GALLERY</span>
          <h2 class="section-title">三端协同实景展厅</h2>
          <p class="section-desc">
            以下全部画面均由本系统本地真实运行拍摄——主机导播台、HDMI 大屏与观众手机三端通过局域网实时联动。
          </p>
        </div>

        <div class="role-tabs" role="tablist" aria-label="三端视角切换">
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'stage' }"
            @click="activeRole = 'stage'"
          >
            大屏展示舞台（/#/stage）
          </button>
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'console' }"
            @click="activeRole = 'console'"
          >
            导播主控台（/#/console）
          </button>
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'mobile' }"
            @click="activeRole = 'mobile'"
          >
            手机参与端（/#/m）
          </button>
        </div>

        <!-- 大屏展示舞台 Tab -->
        <div v-if="activeRole === 'stage'" class="showcase-panel">
          <div class="sub-pills">
            <button
              v-for="(item, idx) in stageSlides"
              :key="item.id"
              type="button"
              class="sub-pill"
              :class="{ active: activeStageIndex === idx }"
              @click="activeStageIndex = idx"
            >
              {{ item.label }}
            </button>
          </div>

          <div class="showcase-body">
            <div class="showcase-media">
              <img
                :src="withBase(currentStageSlide.image)"
                :alt="currentStageSlide.title"
                data-zoomable
              />
            </div>
            <div class="showcase-info">
              <h3>{{ currentStageSlide.title }}</h3>
              <p class="info-desc">{{ currentStageSlide.desc }}</p>
              <ul class="highlight-list">
                <li v-for="point in currentStageSlide.highlights" :key="point">
                  <span class="check-mark">✦</span>
                  <span>{{ point }}</span>
                </li>
              </ul>
              <a :href="withBase(currentStageSlide.docLink)" class="inline-doc-link">
                {{ currentStageSlide.docLabel }} →
              </a>
            </div>
          </div>
        </div>

        <!-- 导播主控台 Tab -->
        <div v-else-if="activeRole === 'console'" class="showcase-panel">
          <div class="sub-pills">
            <button
              v-for="(item, idx) in consoleSlides"
              :key="item.id"
              type="button"
              class="sub-pill"
              :class="{ active: activeConsoleIndex === idx }"
              @click="activeConsoleIndex = idx"
            >
              {{ item.label }}
            </button>
          </div>

          <div class="showcase-body">
            <div class="showcase-media">
              <img
                :src="withBase(currentConsoleSlide.image)"
                :alt="currentConsoleSlide.title"
                data-zoomable
              />
            </div>
            <div class="showcase-info">
              <h3>{{ currentConsoleSlide.title }}</h3>
              <p class="info-desc">{{ currentConsoleSlide.desc }}</p>
              <ul class="highlight-list">
                <li v-for="point in currentConsoleSlide.highlights" :key="point">
                  <span class="check-mark">✦</span>
                  <span>{{ point }}</span>
                </li>
              </ul>
              <a :href="withBase(currentConsoleSlide.docLink)" class="inline-doc-link">
                {{ currentConsoleSlide.docLabel }} →
              </a>
            </div>
          </div>
        </div>

        <!-- 手机参与端 Tab：三屏闭环 -->
        <div v-else class="showcase-panel mobile-trio-panel">
          <div class="mobile-trio-grid">
            <div class="mobile-trio-card">
              <div class="trio-step">STEP 01 · 扫码入池</div>
              <img
                :src="withBase('/screenshots/mobile-join.png')"
                alt="手机参与端实拍：免安装局域网扫码入场登记页"
                data-zoomable
              />
              <h4>1 秒极速扫码入场</h4>
              <p>零外部字体与 CDN 依赖，首屏严格控制在 120KB 以内；入池后写入持久化 HttpOnly 会话，锁屏重亮自动恢复资格。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">STEP 02 · 现场互动</div>
              <img
                :src="withBase('/screenshots/mobile-play.png')"
                alt="手机参与端实拍：红蓝阵营大拔河蓄力与祝福弹幕发送"
                data-zoomable
              />
              <h4>专属游戏手柄 + 实时弹幕</h4>
              <p>主持人切换任意暖场游戏时，手机端毫秒自动变身答题器、拔河蓄力板、数钞票或抢福袋手柄，并随时发射大屏祝福弹幕。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">STEP 03 · 防伪核销</div>
              <img
                :src="withBase('/screenshots/mobile-ticket.png')"
                alt="手机参与端实拍：中奖电子核销凭证与 6 位动态校验码"
                data-zoomable
              />
              <h4>6 位动态防伪领奖凭证</h4>
              <p>开奖瞬间向中奖者手机定向单播 6 位唯一核销码，附带毫秒级动态防伪时钟，有效杜绝截图代领与重复核销。</p>
            </div>
          </div>

          <div class="mobile-trio-footer">
            <a :href="withBase('/guide/mobile-and-redemption')" class="inline-doc-link">
              阅读手机参与端与防刷核销完整指南 →
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 3. 三套盛典视觉皮肤实时切换 ==================== -->
    <section class="section-block section-tinted">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">STITCH CEREMONY SKINS</span>
          <h2 class="section-title">3 套盛典视觉皮肤 · 同机免刷新瞬时换肤</h2>
          <p class="section-desc">
            导播台点击切换皮肤包，正在投影的 HDMI 扩展大屏（含 Three.js 3D 星球与 Canvas 大转盘调色板）自动瞬时同步切换。
          </p>
        </div>

        <div class="skin-switcher">
          <button
            v-for="(skin, key) in themeSkins"
            :key="key"
            type="button"
            class="skin-card-btn"
            :class="{ active: activeSkin === key }"
            @click="activeSkin = key as ThemeSkinKey"
          >
            <div class="skin-swatches">
              <span
                v-for="hex in skin.swatches"
                :key="hex"
                class="swatch"
                :style="{ background: hex }"
              />
            </div>
            <div class="skin-meta">
              <div class="skin-name">{{ skin.name }}</div>
              <div class="skin-tag">{{ skin.tag }}</div>
            </div>
          </button>
        </div>

        <div class="skin-stage-preview">
          <img
            :src="withBase(currentSkin.image)"
            :alt="`大屏皮肤实拍：${currentSkin.name}`"
            data-zoomable
          />
          <div class="skin-caption-bar">
            <div>
              <strong>{{ currentSkin.name }}</strong>
              <span> — {{ currentSkin.desc }}</span>
            </div>
            <a :href="withBase('/guide/custom-studio')" class="inline-doc-link">
              查看品牌与皮肤定制 →
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 4. 六大暖场互动游戏 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">INTERACTIVE WARM-UP ENGINE</span>
          <h2 class="section-title">6 款千人暖场互动游戏 · 告别冷场</h2>
          <p class="section-desc">
            纯内存无锁引擎驱动，所有游戏与抽奖权重深度联动——玩游戏赢加权、拼手速抢福袋，让每位观众全程深度参与。
          </p>
        </div>

        <div class="games-featured-shots">
          <figure class="featured-shot-card">
            <img
              :src="withBase('/screenshots/stage-game.png')"
              alt="大屏互动实拍：红蓝阵营大拔河，胜方抽奖权重翻倍"
              data-zoomable
            />
            <figcaption>红蓝阵营大拔河 · 200ms 削峰聚合驱动大屏对抗，胜方全员享 2× 抽奖权重</figcaption>
          </figure>
          <figure class="featured-shot-card">
            <img
              :src="withBase('/screenshots/stage-danmaku-bag.png')"
              alt="大屏互动实拍：星光弹幕墙与天降福袋雨"
              data-zoomable
            />
            <figcaption>星光弹幕墙 & 天降福袋雨 · 敏感词实时拦截 + O(1) 内存配额防超发</figcaption>
          </figure>
        </div>

        <div class="games-grid">
          <div v-for="game in sixGames" :key="game.name" class="game-card">
            <span class="game-badge">{{ game.badge }}</span>
            <h3>{{ game.name }}</h3>
            <p>{{ game.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 5. 品牌定制中心 + 压测与复盘 ==================== -->
    <section class="section-block section-tinted">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">CUSTOM STUDIO &amp; STRESS BENCHMARK</span>
          <h2 class="section-title">全维度品牌定制 · 开场前 1 分钟千人实弹压测</h2>
          <p class="section-desc">
            从企业 Logo、大屏背景图、三轨离线音频到动态敏感词表，所有素材 100% 本地离线托管；内置 1,000 虚拟观众协程压测器与一键 Excel 全景复盘导出。
          </p>
        </div>

        <div class="studio-pair-grid">
          <div class="studio-card">
            <img
              :src="withBase('/screenshots/console-studio.png')"
              alt="导播台实拍：品牌视觉、图片、音乐与敏感词全维度自定义中心"
              data-zoomable
            />
            <div class="studio-card-body">
              <h3>品牌视觉与三轨音效自定义中心</h3>
              <p>
                自由上传企业 Logo、大屏背景与暗幕遮罩透明度、自定义主题色、BGM / 礼花 / 提示三轨 MP3/WAV 音频及本场屏蔽词，保存后一键热同步至大屏与全场手机。
              </p>
              <a :href="withBase('/guide/custom-studio')" class="inline-doc-link">
                查看自定义配置指南 →
              </a>
            </div>
          </div>

          <div class="studio-card">
            <img
              :src="withBase('/screenshots/console-themes-bench.png')"
              alt="导播台实拍：皮肤切换、分轨音控、1000 虚拟观众协程压测器、Excel 复盘导出与自动更新"
              data-zoomable
            />
            <div class="studio-card-body">
              <h3>千人协程压测 · 全景复盘 · 离线安全自动更新</h3>
              <p>
                开场前 1 分钟一键模拟 200 / 500 / 1,000 虚拟观众高并发压测校验吞吐与 P95 延迟；活动结束后一键导出多 Sheet Excel 复盘报表；支持联网一键静默更新且离线零干扰。
              </p>
              <a :href="withBase('/ops/stress-test-and-export')" class="inline-doc-link">
                查看压测与复盘文档 →
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 6. 千人并发架构指标 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">HIGH-CONCURRENCY ARCHITECTURE</span>
          <h2 class="section-title">为千人现场而生的硬核工程底座</h2>
          <p class="section-desc">
            每一项性能设计都直面真实会场的 Wi-Fi 空口、弱网断连、突发并发与意外断电挑战。
          </p>
        </div>

        <div class="arch-grid">
          <div v-for="item in architectureSpecs" :key="item.title" class="arch-card">
            <div class="arch-metric">{{ item.metric }}</div>
            <h3>{{ item.title }}</h3>
            <p>{{ item.desc }}</p>
          </div>
        </div>

        <!-- 底部行动号召卡片 -->
        <div class="cta-banner">
          <div class="cta-copy">
            <h2>准备好点亮你的下一场盛典了吗？</h2>
            <p>
              下载 macOS（Apple Silicon / Intel）或 Windows x64 独立桌面安装包，或阅读 500~1,000 人大型会场物理组网硬性清单，提前 2 小时稳妥演练。
            </p>
          </div>
          <div class="cta-actions">
            <a :href="withBase('/download')" class="btn-gala btn-gala-primary">
              立即下载桌面端
            </a>
            <a :href="withBase('/ops/venue-networking')" class="btn-gala btn-gala-secondary">
              查看千人组网清单
            </a>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.gala-home {
  color: var(--vp-c-text-1);
  overflow-x: hidden;
}

.container {
  max-width: 1240px;
  margin: 0 auto;
  padding: 0 24px;
}

/* ==================== HERO ==================== */
.hero-section {
  position: relative;
  padding: 64px 0 76px;
  overflow: hidden;
  border-bottom: 1px solid var(--vp-c-divider);
}

.hero-ambient {
  position: absolute;
  border-radius: 999px;
  filter: blur(110px);
  pointer-events: none;
  opacity: 0.42;
}

.hero-ambient-left {
  width: 480px;
  height: 480px;
  top: -160px;
  left: -120px;
  background: radial-gradient(circle, rgba(200, 29, 78, 0.55), transparent 70%);
}

.hero-ambient-right {
  width: 520px;
  height: 520px;
  bottom: -200px;
  right: -120px;
  background: radial-gradient(circle, rgba(243, 198, 182, 0.32), transparent 70%);
}

.hero-grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: minmax(0, 1.02fr) minmax(0, 1.18fr);
  gap: 44px;
  align-items: center;
}

.hero-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 14px;
  border-radius: 999px;
  border: 1px solid var(--gala-border-glow);
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  font-size: 13px;
  font-weight: 600;
  margin-bottom: 20px;
}

.pill-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #4ade80;
  box-shadow: 0 0 10px rgba(74, 222, 128, 0.8);
}

.hero-title {
  margin: 0 0 18px;
  font-size: clamp(28px, 3.1vw, 42px);
  line-height: 1.22;
  font-weight: 800;
  letter-spacing: -0.02em;
}

.title-gradient {
  background: linear-gradient(120deg, #f8d8cc 0%, #e8a898 48%, #d8315b 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

:root:not(.dark) .title-gradient {
  background: linear-gradient(120deg, #b81d48 0%, #7f1232 100%);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
}

.hero-subtitle {
  margin: 0 0 28px;
  font-size: 16px;
  line-height: 1.75;
  color: var(--vp-c-text-2);
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 32px;
}

.btn-gala {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 44px;
  padding: 0 22px;
  border-radius: 999px;
  font-size: 14px;
  font-weight: 700;
  text-decoration: none;
  transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease, background 0.2s ease;
}

.btn-gala:hover {
  transform: translateY(-2px);
}

.btn-gala-primary {
  background: linear-gradient(135deg, #f3c6b6 0%, #e49c87 100%);
  color: #2b0d12;
  box-shadow: 0 12px 28px rgba(243, 198, 182, 0.24);
}

:root:not(.dark) .btn-gala-primary {
  background: linear-gradient(135deg, #c81d4e 0%, #971439 100%);
  color: #fff8f5;
  box-shadow: 0 12px 26px rgba(184, 29, 72, 0.28);
}

.btn-gala-secondary {
  border: 1px solid var(--gala-border-glow);
  background: var(--gala-surface-card);
  color: var(--vp-c-text-1);
}

.btn-gala-secondary:hover {
  border-color: var(--vp-c-brand-1);
}

.btn-gala-ghost {
  border: 1px solid transparent;
  color: var(--vp-c-text-2);
  padding: 0 14px;
}

.btn-gala-ghost:hover {
  color: var(--vp-c-brand-1);
}

.hero-kpis {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  padding-top: 20px;
  border-top: 1px solid var(--vp-c-divider);
}

.kpi-item {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.kpi-value {
  font-size: 20px;
  font-weight: 800;
  color: var(--vp-c-brand-1);
  font-variant-numeric: tabular-nums;
}

.kpi-label {
  font-size: 12px;
  color: var(--vp-c-text-3);
}

/* 右侧实景叠层样机 */
.hero-visual {
  position: relative;
  padding-bottom: 26px;
}

.stage-mockup-frame {
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--gala-border-glow);
  background: #14070b;
  box-shadow: var(--gala-shadow-deep);
}

.mockup-bar {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 10px 14px;
  background: rgba(28, 10, 16, 0.95);
  border-bottom: 1px solid rgba(243, 198, 182, 0.14);
}

.mockup-bar .dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
}

.mockup-bar .dot.red { background: #fb7185; }
.mockup-bar .dot.amber { background: #fbbf24; }
.mockup-bar .dot.green { background: #4ade80; }

.mockup-url {
  margin-left: 8px;
  font-size: 12px;
  color: #cbb0a8;
  font-family: var(--vp-font-family-mono);
}

.stage-hero-img {
  display: block;
  width: 100%;
  height: auto;
  cursor: zoom-in;
}

.phone-mockup-float {
  position: absolute;
  right: -12px;
  bottom: 8px;
  width: 162px;
  padding: 6px;
  border-radius: 26px;
  background: linear-gradient(160deg, rgba(243, 198, 182, 0.45), rgba(34, 12, 20, 0.95));
  box-shadow: 0 24px 56px rgba(0, 0, 0, 0.62);
  transition: transform 0.28s ease;
}

.phone-mockup-float:hover {
  transform: translateY(-4px) scale(1.02);
}

.phone-hero-img {
  display: block;
  width: 100%;
  border-radius: 21px;
  cursor: zoom-in;
}

.visual-hint {
  margin: 14px 0 0;
  font-size: 12px;
  color: var(--vp-c-text-3);
}

/* ==================== 通用区块 ==================== */
.section-block {
  padding: 76px 0;
}

.section-tinted {
  background: var(--vp-c-bg-alt);
  border-top: 1px solid var(--vp-c-divider);
  border-bottom: 1px solid var(--vp-c-divider);
}

.section-header {
  max-width: 760px;
  margin: 0 auto 40px;
  text-align: center;
}

.section-eyebrow {
  display: inline-block;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--vp-c-brand-1);
  margin-bottom: 10px;
}

.section-title {
  margin: 0 0 12px;
  font-size: clamp(24px, 3vw, 34px);
  font-weight: 800;
  line-height: 1.25;
}

.section-desc {
  margin: 0;
  font-size: 15px;
  line-height: 1.75;
  color: var(--vp-c-text-2);
}

/* ==================== 三端展厅 ==================== */
.role-tabs {
  display: flex;
  justify-content: center;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 28px;
}

.role-tab {
  padding: 11px 22px;
  border-radius: 999px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
  color: var(--vp-c-text-2);
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
  transition: all 0.2s ease;
}

.role-tab:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-text-1);
}

.role-tab.active {
  background: var(--vp-c-brand-soft);
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1);
  box-shadow: 0 8px 24px rgba(184, 29, 72, 0.16);
}

.showcase-panel {
  border-radius: 22px;
  border: 1px solid var(--gala-border-glow);
  background: var(--gala-surface-card);
  padding: 24px;
  box-shadow: var(--gala-shadow-deep);
}

.sub-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 22px;
}

.sub-pill {
  padding: 7px 15px;
  border-radius: 10px;
  border: 1px solid var(--vp-c-divider);
  background: transparent;
  color: var(--vp-c-text-2);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.18s ease;
}

.sub-pill.active {
  background: var(--vp-c-brand-1);
  border-color: var(--vp-c-brand-1);
  color: #2b0d12;
}

:root:not(.dark) .sub-pill.active {
  color: #fff8f5;
}

.showcase-body {
  display: grid;
  grid-template-columns: minmax(0, 1.45fr) minmax(0, 0.95fr);
  gap: 28px;
  align-items: center;
}

.showcase-media img {
  display: block;
  width: 100%;
  border-radius: 14px;
  border: 1px solid var(--gala-border-glow);
  box-shadow: 0 18px 44px rgba(0, 0, 0, 0.42);
  cursor: zoom-in;
  background: #14070b;
}

.showcase-info h3 {
  margin: 0 0 12px;
  font-size: 22px;
  font-weight: 800;
  line-height: 1.35;
}

.info-desc {
  margin: 0 0 18px;
  font-size: 14px;
  line-height: 1.75;
  color: var(--vp-c-text-2);
}

.highlight-list {
  list-style: none;
  margin: 0 0 22px;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 11px;
}

.highlight-list li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  font-size: 14px;
  line-height: 1.6;
  color: var(--vp-c-text-1);
}

.check-mark {
  color: var(--vp-c-brand-1);
  flex-shrink: 0;
  margin-top: 1px;
}

.inline-doc-link {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.inline-doc-link:hover {
  text-decoration: underline;
}

/* 手机三联屏 */
.mobile-trio-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 22px;
}

.mobile-trio-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  padding: 18px 16px;
  border-radius: 18px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
}

.trio-step {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.1em;
  color: var(--vp-c-brand-1);
  margin-bottom: 12px;
}

.mobile-trio-card img {
  width: 100%;
  max-width: 220px;
  border-radius: 22px;
  border: 1px solid var(--gala-border-glow);
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.45);
  cursor: zoom-in;
  margin-bottom: 16px;
}

.mobile-trio-card h4 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
}

.mobile-trio-card p {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
}

.mobile-trio-footer {
  margin-top: 22px;
  text-align: center;
}

/* ==================== 皮肤切换 ==================== */
.skin-switcher {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 14px;
  margin-bottom: 24px;
}

.skin-card-btn {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px 18px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
  text-align: left;
  cursor: pointer;
  transition: all 0.2s ease;
}

.skin-card-btn:hover {
  border-color: var(--vp-c-brand-1);
}

.skin-card-btn.active {
  border-color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  box-shadow: 0 10px 28px rgba(184, 29, 72, 0.16);
}

.skin-swatches {
  display: flex;
  gap: 5px;
  flex-shrink: 0;
}

.swatch {
  width: 18px;
  height: 18px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.35);
}

.skin-name {
  font-size: 15px;
  font-weight: 700;
  color: var(--vp-c-text-1);
}

.skin-tag {
  font-size: 11px;
  color: var(--vp-c-text-3);
  margin-top: 3px;
  letter-spacing: 0.05em;
}

.skin-stage-preview {
  border-radius: 20px;
  overflow: hidden;
  border: 1px solid var(--gala-border-glow);
  background: #14070b;
  box-shadow: var(--gala-shadow-deep);
}

.skin-stage-preview img {
  display: block;
  width: 100%;
  cursor: zoom-in;
}

.skin-caption-bar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  padding: 16px 22px;
  background: var(--vp-c-bg-elv);
  border-top: 1px solid var(--vp-c-divider);
  font-size: 14px;
  color: var(--vp-c-text-2);
}

.skin-caption-bar strong {
  color: var(--vp-c-text-1);
}

/* ==================== 6 款游戏 ==================== */
.games-featured-shots {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
  margin-bottom: 24px;
}

.featured-shot-card {
  margin: 0;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--gala-border-glow);
  background: var(--gala-surface-card);
  box-shadow: var(--gala-shadow-deep);
}

.featured-shot-card img {
  display: block;
  width: 100%;
  cursor: zoom-in;
}

.featured-shot-card figcaption {
  padding: 13px 16px;
  font-size: 13px;
  color: var(--vp-c-text-2);
  border-top: 1px solid var(--vp-c-divider);
}

.games-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.game-card {
  padding: 20px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.game-card:hover {
  transform: translateY(-2px);
  border-color: var(--vp-c-brand-1);
}

.game-badge {
  display: inline-block;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: var(--vp-c-brand-1);
  background: var(--vp-c-brand-soft);
  padding: 3px 9px;
  border-radius: 999px;
  margin-bottom: 10px;
}

.game-card h3 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
}

.game-card p {
  margin: 0;
  font-size: 13px;
  line-height: 1.68;
  color: var(--vp-c-text-2);
}

/* ==================== 自定义中心与压测双卡 ==================== */
.studio-pair-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
}

.studio-card {
  border-radius: 20px;
  overflow: hidden;
  border: 1px solid var(--gala-border-glow);
  background: var(--gala-surface-card);
  box-shadow: var(--gala-shadow-deep);
  display: flex;
  flex-direction: column;
}

.studio-card img {
  display: block;
  width: 100%;
  cursor: zoom-in;
  border-bottom: 1px solid var(--vp-c-divider);
}

.studio-card-body {
  padding: 22px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: 1;
}

.studio-card-body h3 {
  margin: 0;
  font-size: 19px;
  font-weight: 800;
}

.studio-card-body p {
  margin: 0 0 4px;
  font-size: 14px;
  line-height: 1.72;
  color: var(--vp-c-text-2);
  flex: 1;
}

/* ==================== 架构与底部 CTA ==================== */
.arch-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 48px;
}

.arch-card {
  padding: 22px 20px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
}

.arch-metric {
  font-size: 24px;
  font-weight: 800;
  color: var(--vp-c-brand-1);
  margin-bottom: 8px;
  font-variant-numeric: tabular-nums;
}

.arch-card h3 {
  margin: 0 0 8px;
  font-size: 16px;
  font-weight: 700;
}

.arch-card p {
  margin: 0;
  font-size: 13px;
  line-height: 1.68;
  color: var(--vp-c-text-2);
}

.cta-banner {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 28px;
  flex-wrap: wrap;
  padding: 34px 36px;
  border-radius: 22px;
  border: 1px solid var(--gala-border-glow);
  background: linear-gradient(
    135deg,
    rgba(184, 29, 72, 0.18) 0%,
    rgba(243, 198, 182, 0.1) 100%
  );
  box-shadow: var(--gala-shadow-deep);
}

.cta-copy {
  max-width: 660px;
}

.cta-copy h2 {
  margin: 0 0 8px;
  font-size: 24px;
  font-weight: 800;
}

.cta-copy p {
  margin: 0;
  font-size: 14px;
  line-height: 1.7;
  color: var(--vp-c-text-2);
}

.cta-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

/* ==================== 响应式 ==================== */
@media (max-width: 1024px) {
  .hero-grid,
  .showcase-body,
  .studio-pair-grid,
  .games-featured-shots {
    grid-template-columns: 1fr;
  }

  .phone-mockup-float {
    right: 12px;
    width: 132px;
  }

  .skin-switcher,
  .games-grid,
  .mobile-trio-grid {
    grid-template-columns: 1fr;
  }

  .arch-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .hero-section {
    padding: 40px 0 56px;
  }

  .hero-kpis,
  .arch-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .phone-mockup-float {
    display: none;
  }

  .showcase-panel {
    padding: 16px;
  }

  .cta-banner {
    padding: 24px 20px;
  }
}
</style>
