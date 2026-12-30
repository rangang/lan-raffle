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
    title: '3D 星河名片球体 · 震撼全场的开奖主舞台',
    desc: '全场嘉宾的头像、姓名与部门汇聚成璀璨旋转的 3D 星海球体，一上大屏瞬间拉满年度盛典仪式感。',
    image: '/screenshots/stage-sphere.png',
    highlights: [
      '支持 500~1,000 人同时汇聚星海，头像与姓名清晰灵动',
      '右下角内置入场二维码，开奖高潮时可在主控台一键隐藏',
      '内置背景音乐与开奖礼花音效，无需外网也能声画俱佳',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
  {
    id: 'helix',
    label: '3D 双螺旋',
    title: '3D 双螺旋星轨 · 科技感与动感兼备',
    desc: '所有参与者名片沿双螺旋星轨盘旋上升，层次分明、律动十足，非常适合科技发布会、新品盛典与年轻化团队年会。',
    image: '/screenshots/stage-helix.png',
    highlights: [
      '立体环绕视角，每一次转动都能看清嘉宾头像与幸运编号',
      '可为不同奖项单独绑定视觉样式，也能现场一键随心切换',
      '适配投影仪、电视墙与大型 LED 巨幕，全屏无黑边',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
  {
    id: 'matrix',
    label: '3D 量子矩阵',
    title: '3D 量子矩阵 · 宏大整齐的立体方阵',
    desc: '全员名片化作多层悬浮的立体量子方阵，秩序感与气势感拉满，大团队、千人峰会亮相极具视觉冲击力。',
    image: '/screenshots/stage-matrix.png',
    highlights: [
      '多层立体纵深排布，数百上千人同屏依然井然有序',
      '点击「开始抽奖」即刻高速穿梭定格幸运得主',
      '支持随时切换回 3D 星河或其他抽奖样式，全程无缝衔接',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
  {
    id: 'slot',
    label: '霓虹老虎机',
    title: '霓虹老虎机 · 悬念拉满的三栏幸运滚筒',
    desc: '幸运编号、幸运得主与所属部门三栏同步飞速滚动，逐栏停顿揭晓，把全场屏息期待的悬念推向顶峰。',
    image: '/screenshots/stage-slot.png',
    highlights: [
      '超大号字体展示头像、姓名与部门，后排观众也能一眼看清',
      '特别适合特等奖、一等奖等单人逐个揭晓的重磅环节',
      '搭配鼓点与礼花音效，仪式感直接拉满',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
  {
    id: 'marquee',
    label: '炫光跑马灯',
    title: '炫光跑马灯 · 经典热闹的逐格跳动抽奖墙',
    desc: '高光光框在嘉宾头像卡片之间飞速跳动穿梭，随着节奏逐渐放缓最终定格中奖者，全场一起喊停气氛超热烈。',
    image: '/screenshots/stage-marquee.png',
    highlights: [
      '30 张精美头像名片同屏呈现，节奏明快、参与感极强',
      '顶部可直接切换当前待抽奖项，操作直观顺手',
      '非常适合部门团建、周年庆与热闹欢乐的晚宴聚会',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
  {
    id: 'wheel',
    label: '幸运大转盘',
    title: '幸运大转盘 · 经典直观的指针抽奖',
    desc: '经典大转盘搭配玫瑰香槟金质感，指针飞转停驻揭晓幸运儿，门店大促、客户答谢、小型聚会一眼就懂。',
    image: '/screenshots/stage-wheel.png',
    highlights: [
      '老少皆宜的经典转盘形式，现场观众零理解门槛',
      '画面简洁大气，自动随当前盛典主题皮肤更换配色',
      '结果全程公平随机，公正透明无暗箱',
    ],
    docLink: '/guide/stage-guide',
    docLabel: '查看全部大屏视觉玩法',
  },
]

const consoleSlides: ScreenshotSlide[] = [
  {
    id: 'raffle',
    label: '奖项与开奖',
    title: '演播级导播主控台 · 一屏掌控全场大屏',
    desc: '专为活动主持人和行政策划设计：中栏管理各级奖项与开奖进度，右侧自带「大屏显示与遥控」面板，随时切换视觉样式、显示隐藏二维码或控制音乐，绝不手忙脚乱。',
    image: '/screenshots/console-raffle.png',
    highlights: [
      '支持上传奖品实物图，清晰记录每个奖项的已抽进度（如 1/3）',
      '右侧遥控栏一键切换 6 大抽奖视觉、倒计时及大屏显示元素',
      '支持「一键投放扩展屏大屏」，主屏操盘、大屏纯净展示互不干扰',
    ],
    docLink: '/guide/console-guide',
    docLabel: '查看导播台操作手册',
  },
  {
    id: 'roster',
    label: '名单与审核',
    title: 'Excel 一键导入 + 现场扫码入场双通道',
    desc: '既可以在活动前直接导入 Excel 员工名单，也可以让现场嘉宾扫码自助入场；支持免审核直接入池、人工审核把关与入场口令保护。',
    image: '/screenshots/console-roster.png',
    highlights: [
      '内置标准 Excel 模板一键下载，数百上千人名单瞬间导入',
      '支持随时手动补录领导或特邀嘉宾，随时修改姓名、部门与权重',
      '支持按姓名、幸运编号或分组快速查找，异常账号一键移出',
    ],
    docLink: '/guide/console-guide',
    docLabel: '了解名单与入场管理',
  },
  {
    id: 'games',
    label: '互动游戏切场',
    title: '6 款暖场互动游戏 · 一键切换燃爆全场',
    desc: '一站到底、红蓝大拔河、弹幕与福袋雨、疯狂数钞票、心有灵犀、马赛克揭秘，所有暖场游戏集中在这里统一发题、开赛与结算。',
    image: '/screenshots/console-games.png',
    highlights: [
      '红蓝拔河获胜队伍可自动获得双倍抽奖概率，游戏与抽奖深度联动',
      '一站到底答对留下的幸存者，可直接作为专属大奖的抽奖名单',
      '顶部随时可「切回 3D 星河主舞台」，控场行云流水',
    ],
    docLink: '/games/interactive-games',
    docLabel: '查看 6 款游戏玩法指南',
  },
  {
    id: 'ops',
    label: '防伪核销与快照',
    title: '6 位防伪码核销台 + 意外断电一键恢复',
    desc: '领奖台输入中奖人手机上的 6 位防伪码即可完成核销发奖，杜绝截图冒领与重复领取；每次开奖自动存档，万一现场断电重启也能一键回到原状态。',
    image: '/screenshots/console-ops.png',
    highlights: [
      '实时统计待核销与已核销进度，核销后中奖人手机立即变更为已领奖',
      '支持按姓名、幸运编号或 6 位核销码秒速查找核验',
      '右上角「断电快照恢复」自动保存历史节点，突发状况从容应对',
    ],
    docLink: '/ops/stress-test-and-export',
    docLabel: '查看断电恢复与复盘导出',
  },
  {
    id: 'studio',
    label: '品牌换肤与定制',
    title: '品牌 Logo、背景图、音乐与敏感词全定制',
    desc: '无需懂设计，在自定义中心直接上传企业 Logo、活动主视觉背景图、专属背景音乐与开奖礼花音效，还能一键切换 3 套高级盛典皮肤。',
    image: '/screenshots/console-studio.png',
    highlights: [
      '大屏背景支持自由调节暗幕透明度，兼顾主视觉美观与文字清晰',
      '可上传自己的背景音乐、开奖礼花声与游戏提示音，保存即生效',
      '支持添加本场屏蔽词，自动过滤观众发送的不雅弹幕与昵称',
    ],
    docLink: '/guide/custom-studio',
    docLabel: '查看品牌与视觉定制指南',
  },
]

const countdownShots = [
  {
    tag: '活动开场',
    title: '盛典即将启幕',
    desc: '开场前全场齐声倒数，星光粒子汇聚，瞬间收拢全场注意力。',
    image: '/screenshots/stage-countdown-opening.png',
  },
  {
    tag: '跨年高潮',
    title: '跨年时刻倒计时',
    desc: '零点跨年、周年庆启动、新品发布关键时刻，大屏同步震撼读秒。',
    image: '/screenshots/stage-countdown-newyear.png',
  },
  {
    tag: '中场提示',
    title: '中场休息 · 精彩继续',
    desc: '茶歇或中场休息倒计时结束，自动绽放礼花温和提醒嘉宾回座。',
    image: '/screenshots/stage-countdown-break.png',
  },
  {
    tag: '圆满落幕',
    title: '烟花祝福结束语',
    desc: '倒计时归零瞬间漫天烟花绽放，呈现「新年快乐！」等定制祝福语。',
    image: '/screenshots/stage-countdown-finale.png',
  },
]

const themeSkins: Record<
  ThemeSkinKey,
  { name: string; tag: string; desc: string; image: string; swatches: string[] }
> = {
  crimson: {
    name: '绛红丝绒 · 摩登晚宴',
    tag: '默认盛典风格 · 企业年会 / 答谢晚宴',
    desc: '深邃丝绒酒红融合玫瑰香槟金微光，热烈大气又不失高级质感，最适合公司年会、周年盛典与客户答谢宴。',
    image: '/screenshots/stage-sphere.png',
    swatches: ['#14070b', '#c81d4e', '#f3c6b6'],
  },
  aurora: {
    name: '暗夜极光 · 赛博盛典',
    tag: '科技先锋风格 · 发布会 / 峰会论坛',
    desc: '深空玄黑搭配极光青与电光紫氛围光晕，前卫炫酷，契合科技新品发布会、行业峰会与创意嘉年华。',
    image: '/screenshots/stage-theme-aurora.png',
    swatches: ['#090d1a', '#38bdf8', '#a855f7'],
  },
  liquid: {
    name: '液态钛银 · 空间玻璃',
    tag: '极简商务风格 · 品牌沙龙 / 高端酒会',
    desc: '冷冽石墨底色辅以液态银白与冰蓝光晕，克制雅致，适合高端品牌沙龙、投融资峰会与商务闭门宴。',
    image: '/screenshots/stage-theme-titanium.png',
    swatches: ['#0b1015', '#94a3b8', '#e2e8f0'],
  },
}

const sixGames = [
  {
    badge: '游戏 01',
    name: '一站到底 · 知识淘汰赛',
    desc: '大屏出题、全场手机限时抢答，答错自动淘汰，坚持到最后的学霸可直接抽取专属王者大奖。',
  },
  {
    badge: '游戏 02',
    name: '红蓝阵营大拔河',
    desc: '全场自动分成红蓝两队，手机疯狂点击蓄力拉扯大屏拔河绳，获胜队伍全员抽奖中奖概率直接翻倍！',
  },
  {
    badge: '游戏 03',
    name: '星光弹幕墙 & 天降福袋雨',
    desc: '观众发送祝福弹幕直上巨幕，满屏福袋雨限时开抢，主持人还能随时一键「定格弹幕抽锦鲤」。',
  },
  {
    badge: '游戏 04',
    name: '疯狂数钞票 · 迎财神',
    desc: '手指滑屏拼手速数钞票，大屏实时滚动手速王排行榜，还支持先跑预选赛再让前几名展开巅峰决赛。',
  },
  {
    badge: '游戏 05',
    name: '心有灵犀 · 多数派挑战',
    desc: '围绕趣味话题全场投票，揭晓最默契的大多数，同时趣味点名「特立独行」少数派，瞬间笑翻全场。',
  },
  {
    badge: '游戏 06',
    name: '马赛克大揭秘',
    desc: '可上传公司产品图、团建合照或高管童年照，画面从模糊到清晰逐步揭晓，猜中越快得分越高。',
  },
]

const trustHighlights = [
  {
    metric: '0 外网依赖',
    title: '酒店没网照常稳稳开奖',
    desc: '所有功能都在你自己的电脑里独立运行，不依赖酒店外网、不担心网络卡顿或平台限流，只要连上现场 Wi-Fi 就能畅快开玩。',
  },
  {
    metric: '扫码即用',
    title: '免下载 App · 锁屏不掉资格',
    desc: '观众用手机相机或微信一扫即入，还能上传自拍头像上大屏；中途手机锁屏、切出去回微信，抽奖资格依然稳稳保留。',
  },
  {
    metric: '防伪核销',
    title: '大屏隐私保护 · 杜绝截图冒领',
    desc: '大屏公布中奖时自动隐藏敏感信息与领奖码，6 位动态防伪核销码只发到中奖人本人手机，领奖台扫码/输码一次核销。',
  },
  {
    metric: '断电兜底',
    title: '自动存档 · 会后一键出表',
    desc: '每次开奖和发奖都会自动保存进度，万一现场意外断电也能一键恢复；活动结束一键导出完整 Excel 领奖报表，轻松交差。',
  },
]

const useScenarios = [
  {
    title: '企业年会与答谢晚宴',
    desc: '3D 星河大屏 + 6 款暖场互动 + 员工 Excel 白名单导入，500~1,000 人大场面轻松控场。',
  },
  {
    title: '门店大促与商场周年庆',
    desc: '支持扫码人工审核小票入池、幸运大转盘视觉与防截图动态核销码，领奖安全不出错。',
  },
  {
    title: '跨年派对与新品发布会',
    desc: '专属跨年/开场仪式倒计时与烟花结束语，搭配暗夜极光皮肤与自定义企业 Logo，格调拉满。',
  },
  {
    title: '团队团建与婚宴派对',
    desc: '免费下载、一台笔记本 + 普通路由器就能开场，拍照上传头像上大屏，人人都是主角。',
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
            <span>无需外网 · 免费使用 · 专治大型活动冷场与卡顿</span>
          </div>

          <h1 class="hero-title">
            <span class="title-gradient">星河抽奖</span>
            <br />
            让每一场盛典都惊艳全场
          </h1>

          <p class="hero-subtitle">
            专为企业年会、品牌发布会、门店大促与千人盛典打造的大屏互动抽奖工具。
            只需<strong>一台普通笔记本电脑</strong>，哪怕会场完全断外网，也能稳定承载
            <strong>500~1,000 人</strong>同步扫码上大屏，畅玩 <strong>6 大炫酷抽奖视觉</strong>、
            <strong>仪式感倒计时烟花</strong>与 <strong>6 款暖场互动游戏</strong>，从入场到防伪领奖一站搞定。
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
          <p class="visual-hint">提示：页面中所有软件实拍截图均可点击放大查看高清细节</p>
        </div>
      </div>
    </section>

    <!-- ==================== 2. 三端真实界面实景展厅 ==================== -->
    <section class="section-block">
      <div class="container">
        <div class="section-header">
          <span class="section-eyebrow">REAL PRODUCT SHOWCASE</span>
          <h2 class="section-title">真实界面一览 · 电脑控场、大屏炫目、手机秒玩</h2>
          <p class="section-desc">
            以下全部画面均为软件真实运行截图——主持人在电脑前轻松操盘，外接大屏纯净呈现视觉盛宴，观众拿出手机扫一扫就能加入狂欢。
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
              <h4>扫码秒入场 · 传头像上大屏</h4>
              <p>无需下载 App、无需关注公众号，填写姓名即可进入奖池，还能随手上传自拍头像直上大屏星海。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">第 2 步 · 候场与弹幕</div>
              <img
                :src="withBase('/screenshots/mobile-home.png')"
                alt="手机端实拍：互动大厅、发祝福弹幕与随时修改资料"
                data-zoomable
              />
              <h4>随时发祝福弹幕 · 随时改资料</h4>
              <p>入池后获得专属幸运编号与红蓝阵营身份，随时给大屏发祝福弹幕；填错名字也能点「改资料」即时更正。</p>
            </div>

            <div class="mobile-trio-card">
              <div class="trio-step">第 3 步 · 同步玩互动</div>
              <img
                :src="withBase('/screenshots/mobile-quiz.png')"
                alt="手机端实拍：一站到底淘汰赛实时答题界面"
                data-zoomable
              />
              <h4>自动变身游戏手柄 &amp; 领奖凭证</h4>
              <p>主持人开启任意暖场游戏，手机自动秒变答题器、拔河手柄或抢福袋界面；中奖后第一时间收到专属防伪领奖码。</p>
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
          <h2 class="section-title">仪式感时刻倒计时 · 归零绽放漫天烟花</h2>
          <p class="section-desc">
            无论是盛典开场、跨年零点倒数，还是中场休息提醒回座，只需在导播台一键切换「时刻倒计时」，就能让全场共同定格难忘瞬间。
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
          <h2 class="section-title">3 套高级盛典皮肤 · 一键秒换全场格调</h2>
          <p class="section-desc">
            在导播台点一下即可为正在投影的大屏实时换肤，无需重启、无需刷新；还可以上传自己的企业 Logo、主视觉背景图和专属音乐。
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
          <h2 class="section-title">6 款全场暖场互动游戏 · 彻底告别冷场</h2>
          <p class="section-desc">
            别让观众只在开奖那 10 秒才抬头看屏幕！内置 6 款人人都能立刻上手的大屏互动游戏，玩游戏赢双倍中奖概率、拼手速抢福袋，全场嗨翻天。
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
          <h2 class="section-title">为什么活动主办方都放心选择星河抽奖？</h2>
          <p class="section-desc">
            每一处细节都围绕「现场绝不出岔子」打磨，让行政、HR、主持人和活动策划从容hold住每一场重要活动。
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
            <h2>准备好点亮你的下一场活动了吗？</h2>
            <p>
              支持苹果 Mac 与 Windows 电脑，双击安装即可直接打开使用，无需任何复杂配置。现在就下载体验，5 分钟就能跑通整套流程！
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
