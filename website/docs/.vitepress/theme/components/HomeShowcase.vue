<script setup lang="ts">
import { computed, ref } from 'vue'
import { withBase } from 'vitepress'

type ShowcaseRole = 'stage' | 'console' | 'mobile'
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
const activeStageIndex = ref(0)
const activeConsoleIndex = ref(0)
const activeSkin = ref<ThemeSkinKey>('crimson')

const stageSlides: ScreenshotSlide[] = [
  {
    id: 'sphere',
    label: '3D 星河',
    title: '3D 星河名片球体',
    desc: '嘉宾头像与姓名汇聚成旋转星海，一上大屏拉满盛典仪式感。',
    image: '/screenshots/stage-sphere.png',
    highlights: [
      '支持千人同屏汇聚星海，头像姓名清晰灵动',
      '内置入场二维码，开奖时可一键隐藏',
      '自带背景音乐与礼花音效，离线也能声画俱佳',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
  {
    id: 'helix',
    label: '3D 双螺旋',
    title: '3D 双螺旋星轨',
    desc: '参与者名片沿双螺旋盘旋上升，适合发布会与年轻化团队年会。',
    image: '/screenshots/stage-helix.png',
    highlights: [
      '立体环绕视角，头像与幸运编号一目了然',
      '支持按奖项绑定视觉，也可现场随时切换',
      '适配投影仪与 LED 巨幕，全屏无黑边',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
  {
    id: 'matrix',
    label: '3D 量子矩阵',
    title: '3D 量子矩阵',
    desc: '全员名片化作多层立体方阵，大团队与千人峰会气势十足。',
    image: '/screenshots/stage-matrix.png',
    highlights: [
      '多层纵深排布，千人同屏依然井然有序',
      '一键启动高速穿梭，瞬间定格幸运得主',
      '支持与其他抽奖视觉无缝切换',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
  {
    id: 'slot',
    label: '霓虹老虎机',
    title: '霓虹老虎机',
    desc: '编号、姓名与部门三栏飞速滚动、逐栏停顿，悬念感拉满。',
    image: '/screenshots/stage-slot.png',
    highlights: [
      '超大号字体展示，后排观众也能一眼看清',
      '适合特等奖、一等奖等单人重磅揭晓',
      '搭配鼓点与礼花音效，仪式感十足',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
  {
    id: 'marquee',
    label: '炫光跑马灯',
    title: '炫光跑马灯',
    desc: '高光光框在头像墙间飞速跳动定格，节奏明快、气氛热烈。',
    image: '/screenshots/stage-marquee.png',
    highlights: [
      '30 张头像名片同屏呈现，全场互动感强',
      '顶部快捷切换待抽奖项，操盘直观顺手',
      '适合部门团建、周年庆与晚宴聚会',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
  {
    id: 'wheel',
    label: '幸运大转盘',
    title: '幸运大转盘',
    desc: '经典大转盘搭配香槟金质感，门店大促与答谢会一眼就懂。',
    image: '/screenshots/stage-wheel.png',
    highlights: [
      '经典转盘形式，观众零理解门槛',
      '配色随当前盛典主题皮肤自动切换',
      '全程公平随机，公正透明',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉',
  },
]

const consoleSlides: ScreenshotSlide[] = [
  {
    id: 'raffle',
    label: '奖项与开奖',
    title: '演播级导播主控台',
    desc: '中栏管奖项进度，右侧遥控大屏视觉、二维码与音乐，一屏掌控全场。',
    image: '/screenshots/console-raffle.png',
    highlights: [
      '支持上传奖品图，实时记录各奖项已抽进度',
      '右侧一键切换 6 大视觉、倒计时与大屏元素',
      '一键投放扩展屏，主屏操盘与大屏展示互不干扰',
    ],
    docLink: '/guide/console-guide',
    docLabel: '查看导播台手册',
  },
  {
    id: 'roster',
    label: '名单与审核',
    title: 'Excel 导入 + 扫码入场',
    desc: '支持提前导入员工名单或现场扫码入池，可选免审、人工审核或口令保护。',
    image: '/screenshots/console-roster.png',
    highlights: [
      '内置 Excel 模板，千人名单一键导入',
      '随时补录嘉宾，修改姓名、部门与中奖权重',
      '支持按姓名/编号快搜，异常账号一键移出',
    ],
    docLink: '/guide/console-guide',
    docLabel: '了解名单管理',
  },
  {
    id: 'games',
    label: '互动游戏切场',
    title: '6 款暖场游戏一键切场',
    desc: '拔河、答题、弹幕福袋雨等 6 款游戏集中发题、开赛与结算。',
    image: '/screenshots/console-games.png',
    highlights: [
      '红蓝拔河胜方自动享双倍抽奖权重',
      '一站到底幸存者可直接作为专属大奖奖池',
      '顶部随时一键切回 3D 星河主舞台',
    ],
    docLink: '/games/interactive-games',
    docLabel: '查看 6 款游戏指南',
  },
  {
    id: 'ops',
    label: '防伪核销与快照',
    title: '6 位防伪核销 + 断电恢复',
    desc: '凭手机 6 位动态码核销防冒领；每次开奖自动存档，意外断电一键还原。',
    image: '/screenshots/console-ops.png',
    highlights: [
      '实时统计核销进度，核销后手机端同步变更为已领奖',
      '按姓名、编号或 6 位码秒速查找核验',
      '自动保存历史快照，突发断电从容恢复',
    ],
    docLink: '/ops/stress-test-and-export',
    docLabel: '查看恢复与导出',
  },
  {
    id: 'studio',
    label: '品牌换肤与定制',
    title: 'Logo、背景与音效全定制',
    desc: '上传企业 Logo、主视觉背景与专属音效，一键切换 3 套盛典皮肤。',
    image: '/screenshots/console-studio.png',
    highlights: [
      '支持调节背景暗幕透明度，兼顾美观与清晰',
      '自定义背景音乐、礼花声与游戏音效，保存即生效',
      '内置屏蔽词过滤，自动拦截不雅弹幕与昵称',
    ],
    docLink: '/guide/custom-studio',
    docLabel: '查看品牌定制指南',
  },
]

const countdownShots = [
  {
    tag: '活动开场',
    title: '盛典即将启幕',
    desc: '全场齐声倒数，星光粒子汇聚，瞬间收拢注意力。',
    image: '/screenshots/stage-countdown-opening.png',
  },
  {
    tag: '跨年高潮',
    title: '跨年时刻倒计时',
    desc: '零点跨年、周年庆或新品发布，大屏同步震撼读秒。',
    image: '/screenshots/stage-countdown-newyear.png',
  },
  {
    tag: '中场提示',
    title: '中场休息倒计时',
    desc: '茶歇倒计时结束自动绽放礼花，温和提醒嘉宾回座。',
    image: '/screenshots/stage-countdown-break.png',
  },
  {
    tag: '圆满落幕',
    title: '烟花祝福结束语',
    desc: '归零瞬间漫天烟花绽放，定格专属定制祝福语。',
    image: '/screenshots/stage-countdown-finale.png',
  },
]

const themeSkins: Record<
  ThemeSkinKey,
  { name: string; tag: string; desc: string; image: string; swatches: string[] }
> = {
  crimson: {
    name: '绛红丝绒 · 摩登晚宴',
    tag: '默认风格 · 企业年会 / 晚宴',
    desc: '丝绒酒红融合玫瑰香槟金，大气热烈，适合年会与答谢宴。',
    image: '/screenshots/stage-sphere.png',
    swatches: ['#14070b', '#c81d4e', '#f3c6b6'],
  },
  aurora: {
    name: '暗夜极光 · 赛博盛典',
    tag: '科技先锋 · 发布会 / 峰会',
    desc: '深空玄黑搭配极光青紫光晕，契合科技发布会与行业峰会。',
    image: '/screenshots/stage-theme-aurora.png',
    swatches: ['#090d1a', '#38bdf8', '#a855f7'],
  },
  liquid: {
    name: '液态钛银 · 空间玻璃',
    tag: '极简商务 · 沙龙 / 酒会',
    desc: '冷冽石墨底色配液态银白光晕，克制雅致，适合商务沙龙。',
    image: '/screenshots/stage-theme-titanium.png',
    swatches: ['#0b1015', '#94a3b8', '#e2e8f0'],
  },
}

const sixGames = [
  {
    badge: '游戏 01',
    name: '一站到底 · 知识淘汰赛',
    desc: '大屏出题、手机限时抢答，答错淘汰，最终幸存者可抽专属大奖。',
  },
  {
    badge: '游戏 02',
    name: '红蓝阵营大拔河',
    desc: '全场分队拼手速拉绳，获胜阵营全员抽奖概率直接翻倍。',
  },
  {
    badge: '游戏 03',
    name: '星光弹幕墙 & 福袋雨',
    desc: '祝福弹幕直上巨幕，限时狂抢福袋雨，支持一键定格抽锦鲤。',
  },
  {
    badge: '游戏 04',
    name: '疯狂数钞票 · 迎财神',
    desc: '滑屏拼手速数钞票，大屏实时冲榜，支持预选赛与巅峰决赛。',
  },
  {
    badge: '游戏 05',
    name: '心有灵犀 · 多数派挑战',
    desc: '趣味话题全场投票，揭晓最默契多数派，趣味点名少数派。',
  },
  {
    badge: '游戏 06',
    name: '马赛克大揭秘',
    desc: '上传产品图或团建合照，画面由模糊变清晰，越快猜中得分越高。',
  },
]

const trustHighlights = [
  {
    metric: '0 外网依赖',
    title: '断网照常稳稳开奖',
    desc: '本地电脑独立运行，连上现场局域网即可开玩，告别卡顿与限流。',
  },
  {
    metric: '扫码即用',
    title: '免装 App · 锁屏不掉线',
    desc: '微信/相机一扫即入，支持上传头像上大屏，中途锁屏仍保留资格。',
  },
  {
    metric: '防伪核销',
    title: '隐私保护 · 杜绝冒领',
    desc: '大屏隐藏领奖码，6 位动态码仅发至本人手机，一次核销防截图。',
  },
  {
    metric: '断电兜底',
    title: '自动存档 · 一键出表',
    desc: '开奖自动保存快照，断电可一键恢复，会后一键导出 Excel 报表。',
  },
]

const useScenarios = [
  {
    title: '企业年会与晚宴',
    desc: '3D 星河大屏 + 暖场游戏 + Excel 导入，千人现场轻松控场。',
  },
  {
    title: '门店大促与周年庆',
    desc: '支持扫码审核入池、幸运大转盘与动态防伪核销，发奖不出错。',
  },
  {
    title: '跨年与新品发布会',
    desc: '仪式倒计时与烟花结束语，搭配极光皮肤与自定义企业 Logo。',
  },
  {
    title: '团队团建与派对',
    desc: '免费下载，一台笔记本配路由器即开即玩，上传头像人人是主角。',
  },
]

const currentStageSlide = computed(() => stageSlides[activeStageIndex.value])
const currentConsoleSlide = computed(() => consoleSlides[activeConsoleIndex.value])
const currentSkin = computed(() => themeSkins[activeSkin.value])
</script>

<template>
  <div class="gala-home">
    <!-- ==================== 1. HERO 首屏宣传区 ==================== -->
    <section class="hero-section">
      <div class="hero-ambient hero-ambient-left" aria-hidden="true" />
      <div class="hero-ambient hero-ambient-right" aria-hidden="true" />

      <div class="container hero-grid">
        <div class="hero-copy">
          <div class="hero-pill">
            <span class="pill-dot" />
            <span>无需外网 · 免费使用 · 稳撑千人现场</span>
          </div>

          <h1 class="hero-title">
            <span class="title-gradient">星河抽奖</span>
            <br />
            让每一场盛典惊艳全场
          </h1>

          <p class="hero-subtitle">
            一台电脑、无需外网，即可稳定承载 <strong>500~1,000 人</strong>扫码互动。
            内置 <strong>6 大抽奖视觉</strong>、<strong>仪式倒计时烟花</strong>与 <strong>6 款暖场游戏</strong>，从入场到防伪领奖一站搞定。
          </p>

          <div class="hero-actions">
            <a :href="withBase('/download')" class="btn-gala btn-gala-primary">
              免费下载桌面版
            </a>
            <a :href="withBase('/guide/getting-started')" class="btn-gala btn-gala-secondary">
              5 分钟上手教程
            </a>
            <a :href="withBase('/guide/stage-guide')" class="btn-gala btn-gala-ghost">
              浏览全部大屏效果 →
            </a>
          </div>

          <div class="hero-kpis">
            <div class="kpi-item">
              <span class="kpi-value">1,000 人</span>
              <span class="kpi-label">单台电脑稳定承载</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">6 大视觉</span>
              <span class="kpi-label">3D 星河到老虎机随心切</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">6 款游戏</span>
              <span class="kpi-label">全场扫码互动不冷场</span>
            </div>
            <div class="kpi-item">
              <span class="kpi-value">0 外网</span>
              <span class="kpi-label">酒店断网照常稳稳开奖</span>
            </div>
          </div>
        </div>

        <div class="hero-visual">
          <div class="stage-mockup-frame">
            <div class="mockup-bar">
              <span class="dot red" />
              <span class="dot amber" />
              <span class="dot green" />
              <span class="mockup-url">大屏实景 · 3D 星河盛典主舞台</span>
            </div>
            <img
              :src="withBase('/screenshots/stage-sphere.png')"
              alt="星河抽奖大屏实拍：3D 星河名片球体与现场扫码卡片"
              data-zoomable
              class="stage-hero-img"
            />
          </div>

          <div class="phone-mockup-float">
            <img
              :src="withBase('/screenshots/mobile-join.png')"
              alt="观众手机扫码入场实拍：支持上传真人头像直上大屏"
              data-zoomable
              class="phone-hero-img"
            />
          </div>
          <p class="visual-hint">点击任意实拍截图可放大查看高清细节</p>
        </div>
      </div>
    </section>

    <!-- ==================== 2. 三端真实界面实景展厅 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">REAL PRODUCT SHOWCASE</span>
          <h2 class="section-title">三端实景一览 · 控场、大屏、手机协同</h2>
          <p class="section-desc">
            以下均为真实运行截图：电脑轻松控场，大屏纯净炫目，观众扫码秒玩。
          </p>
        </div>

        <div class="role-tabs" role="tablist" aria-label="三端视角切换">
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'stage' }"
            @click="activeRole = 'stage'"
          >
            大屏抽奖舞台（6 大视觉）
          </button>
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'console' }"
            @click="activeRole = 'console'"
          >
            主持人导播主控台
          </button>
          <button
            type="button"
            class="role-tab"
            :class="{ active: activeRole === 'mobile' }"
            @click="activeRole = 'mobile'"
          >
            观众手机参与端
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

        <!-- 主持人导播主控台 Tab -->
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

        <!-- 观众手机参与端 Tab：三屏真实闭环 -->
        <div v-else class="showcase-panel mobile-trio-panel">
          <div class="mobile-trio-grid">
            <div class="mobile-trio-card">
              <div class="trio-step">第 1 步 · 扫码入场</div>
              <img
                :src="withBase('/screenshots/mobile-join.png')"
                alt="手机端实拍：免安装扫码入池与头像上传"
                data-zoomable
              />
              <h4>扫码入场 · 传头像上大屏</h4>
              <p>免装 App，填姓名即入池，支持上传自拍头像直上大屏。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">第 2 步 · 候场与弹幕</div>
              <img
                :src="withBase('/screenshots/mobile-home.png')"
                alt="手机端实拍：互动大厅、发祝福弹幕与随时修改资料"
                data-zoomable
              />
              <h4>发祝福弹幕 · 随时改资料</h4>
              <p>获取专属编号与阵营身份，随时发祝福弹幕或更正姓名信息。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">第 3 步 · 同步玩互动</div>
              <img
                :src="withBase('/screenshots/mobile-quiz.png')"
                alt="手机端实拍：一站到底淘汰赛实时答题界面"
                data-zoomable
              />
              <h4>秒变游戏手柄 &amp; 防伪领奖</h4>
              <p>游戏开赛自动切换答题/拔河界面，中奖即时收到 6 位防伪领奖码。</p>
            </div>
          </div>

          <div class="mobile-trio-footer">
            <a :href="withBase('/guide/mobile-and-redemption')" class="inline-doc-link">
              查看观众扫码参与与防伪领奖完整说明 →
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 3. 仪式感时刻倒计时与烟花 ==================== -->
    <section class="section-block section-tinted">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">CEREMONY COUNTDOWN &amp; FIREWORKS</span>
          <h2 class="section-title">仪式感倒计时 · 归零绽放烟花</h2>
          <p class="section-desc">
            开场、跨年、中场休息一键切换倒计时，归零瞬间绽放漫天烟花。
          </p>
        </div>

        <div class="countdown-grid">
          <figure v-for="shot in countdownShots" :key="shot.title" class="countdown-card">
            <div class="countdown-media">
              <img :src="withBase(shot.image)" :alt="shot.title" data-zoomable />
              <span class="countdown-tag">{{ shot.tag }}</span>
            </div>
            <figcaption class="countdown-body">
              <h3>{{ shot.title }}</h3>
              <p>{{ shot.desc }}</p>
            </figcaption>
          </figure>
        </div>
      </div>
    </section>

    <!-- ==================== 4. 三套盛典视觉皮肤实时切换 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">CEREMONY THEME SKINS</span>
          <h2 class="section-title">3 套盛典皮肤 · 一键实时换肤</h2>
          <p class="section-desc">
            大屏实时换肤无需刷新，同时支持自定义企业 Logo、背景图与专属音效。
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
              了解品牌与皮肤定制 →
            </a>
          </div>
        </div>
      </div>
    </section>

    <!-- ==================== 5. 六大暖场互动游戏 ==================== -->
    <section class="section-block section-tinted">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">INTERACTIVE WARM-UP GAMES</span>
          <h2 class="section-title">6 款暖场互动游戏 · 全场不冷场</h2>
          <p class="section-desc">
            内置 6 款大屏扫码游戏，玩游戏赢双倍中奖概率、拼手速抢福袋。
          </p>
        </div>

        <div class="games-featured-shots">
          <figure class="featured-shot-card">
            <img
              :src="withBase('/screenshots/stage-game.png')"
              alt="大屏实拍：红蓝阵营大拔河，胜方全员抽奖概率翻倍"
              data-zoomable
            />
            <figcaption>红蓝阵营大拔河 · 全场分队拼手速拉绳，获胜阵营全员享双倍抽奖权重</figcaption>
          </figure>
          <figure class="featured-shot-card">
            <img
              :src="withBase('/screenshots/stage-danmaku-bag.png')"
              alt="大屏实拍：星光弹幕墙与天降福袋雨"
              data-zoomable
            />
            <figcaption>星光弹幕墙 &amp; 天降福袋雨 · 满屏祝福上大屏，支持敏感词自动过滤与定格抽锦鲤</figcaption>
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

    <!-- ==================== 6. 为什么主办方都放心用它 + 适用场景 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">BUILT FOR PEACE OF MIND</span>
          <h2 class="section-title">稳稳撑住每一场重要活动</h2>
          <p class="section-desc">
            从离线运行到断电兜底，为现场零失误打磨每一处细节。
          </p>
        </div>

        <div class="arch-grid">
          <div v-for="item in trustHighlights" :key="item.title" class="arch-card">
            <div class="arch-metric">{{ item.metric }}</div>
            <h3>{{ item.title }}</h3>
            <p>{{ item.desc }}</p>
          </div>
        </div>

        <div class="scenarios-wrap">
          <h3 class="scenarios-heading">适合哪些活动场景？</h3>
          <div class="scenarios-grid">
            <div v-for="scene in useScenarios" :key="scene.title" class="scenario-card">
              <h4>{{ scene.title }}</h4>
              <p>{{ scene.desc }}</p>
            </div>
          </div>
        </div>

        <!-- 底部行动号召卡片 -->
        <div class="cta-banner">
          <div class="cta-copy">
            <h2>点亮你的下一场活动</h2>
            <p>
              支持 Mac 与 Windows，双击安装即用，5 分钟跑通全场流程。
            </p>
          </div>
          <div class="cta-actions">
            <a :href="withBase('/download')" class="btn-gala btn-gala-primary">
              立即免费下载
            </a>
            <a :href="withBase('/guide/getting-started')" class="btn-gala btn-gala-secondary">
              看 5 分钟上手指南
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
  width: 156px;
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
  max-width: 210px;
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

/* ==================== 仪式感倒计时 ==================== */
.countdown-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.countdown-card {
  margin: 0;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--gala-border-glow);
  background: var(--gala-surface-card);
  box-shadow: var(--gala-shadow-deep);
  transition: transform 0.2s ease, border-color 0.2s ease;
}

.countdown-card:hover {
  transform: translateY(-2px);
  border-color: var(--vp-c-brand-1);
}

.countdown-media {
  position: relative;
  background: #14070b;
}

.countdown-media img {
  display: block;
  width: 100%;
  cursor: zoom-in;
}

.countdown-tag {
  position: absolute;
  top: 12px;
  left: 12px;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  background: rgba(20, 7, 11, 0.82);
  color: #f3c6b6;
  border: 1px solid rgba(243, 198, 182, 0.35);
  backdrop-filter: blur(8px);
}

.countdown-body {
  padding: 16px 18px 18px;
  border-top: 1px solid var(--vp-c-divider);
}

.countdown-body h3 {
  margin: 0 0 6px;
  font-size: 16px;
  font-weight: 700;
}

.countdown-body p {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
  color: var(--vp-c-text-2);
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

/* ==================== 安心保障 + 适用场景 + 底部 CTA ==================== */
.arch-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 16px;
  margin-bottom: 40px;
}

.arch-card {
  padding: 22px 20px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
}

.arch-metric {
  font-size: 22px;
  font-weight: 800;
  color: var(--vp-c-brand-1);
  margin-bottom: 8px;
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

.scenarios-wrap {
  margin-bottom: 44px;
}

.scenarios-heading {
  margin: 0 0 18px;
  text-align: center;
  font-size: 20px;
  font-weight: 800;
}

.scenarios-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 14px;
}

.scenario-card {
  padding: 18px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
}

.scenario-card h4 {
  margin: 0 0 8px;
  font-size: 15px;
  font-weight: 700;
  color: var(--vp-c-brand-1);
}

.scenario-card p {
  margin: 0;
  font-size: 13px;
  line-height: 1.65;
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
  .games-featured-shots,
  .countdown-grid {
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

  .arch-grid,
  .scenarios-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .hero-section {
    padding: 40px 0 56px;
  }

  .hero-kpis,
  .arch-grid,
  .scenarios-grid {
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
