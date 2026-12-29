import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: '星河盛典 · 局域网互动抽奖',
  titleTemplate: ':title | 星河盛典 LAN Raffle',
  description:
    '纯本地离线、零云端依赖的三端互动抽奖与千人暖场游戏桌面系统，基于 Tauri v2 + React 19 + FastAPI + SQLite WAL 构建。',
  base: '/',
  cleanUrls: true,
  lastUpdated: true,
  appearance: 'dark',

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/logo.png' }],
    ['meta', { name: 'theme-color', content: '#14070b' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:url', content: 'https://raffle.ggbbx.cn/' }],
    ['meta', { property: 'og:title', content: '星河盛典 · 局域网互动抽奖现场系统' }],
    [
      'meta',
      {
        property: 'og:description',
        content: '纯本地离线、零云端依赖，一台主机稳定承载 500~1,000 人局域网扫码抽奖与六大暖场互动游戏。',
      },
    ],
  ],

  themeConfig: {
    logo: '/logo.png',
    siteTitle: '星河盛典 LAN Raffle',

    nav: [
      { text: '首页', link: '/' },
      { text: '使用指南', link: '/guide/what-is-lan-raffle', activeMatch: '/guide/' },
      { text: '6 款互动游戏', link: '/games/interactive-games', activeMatch: '/games/' },
      { text: '千人组网与运维', link: '/ops/venue-networking', activeMatch: '/ops/' },
      { text: '下载桌面端', link: '/download' },
      {
        text: 'v1.0.2',
        items: [
          { text: '下载中心（macOS / Windows）', link: '/download' },
          { text: 'GitHub Releases', link: 'https://github.com/rangang/lan-raffle/releases' },
          { text: '开发与发版流水线', link: '/ops/development-and-release' },
        ],
      },
    ],

    sidebar: {
      '/guide/': [
        {
          text: '快速开始',
          items: [
            { text: '产品简介与三端离线架构', link: '/guide/what-is-lan-raffle' },
            { text: '5 分钟快速上手与安装', link: '/guide/getting-started' },
          ],
        },
        {
          text: '三端实操手册',
          items: [
            { text: '导播主控台完全操作手册', link: '/guide/console-guide' },
            { text: '大屏展示舞台与多屏投放', link: '/guide/stage-guide' },
            { text: '手机参与端与防刷核销闭环', link: '/guide/mobile-and-redemption' },
            { text: '品牌视觉、三轨音效与主题皮肤', link: '/guide/custom-studio' },
          ],
        },
        {
          text: '进阶实战',
          items: [
            { text: '6 款暖场互动游戏指南', link: '/games/interactive-games' },
            { text: '千人会场物理组网清单', link: '/ops/venue-networking' },
          ],
        },
      ],
      '/games/': [
        {
          text: '暖场互动玩法',
          items: [
            { text: '6 款暖场互动游戏实战指南', link: '/games/interactive-games' },
          ],
        },
        {
          text: '关联操作',
          items: [
            { text: '导播主控台操作手册', link: '/guide/console-guide' },
            { text: '手机参与端交互说明', link: '/guide/mobile-and-redemption' },
          ],
        },
      ],
      '/ops/': [
        {
          text: '大型会场部署与运维',
          items: [
            { text: '千人会场物理组网硬性清单', link: '/ops/venue-networking' },
            { text: '千人压测、断电快照与复盘导出', link: '/ops/stress-test-and-export' },
            { text: '本地开发、Sidecar 与自动发版', link: '/ops/development-and-release' },
            { text: '现场常见问题排查（FAQ）', link: '/ops/faq' },
          ],
        },
      ],
    },

    socialLinks: [{ icon: 'github', link: 'https://github.com/rangang/lan-raffle' }],

    outline: {
      level: [2, 3],
      label: '本页目录',
    },

    docFooter: {
      prev: '上一篇',
      next: '下一篇',
    },

    lastUpdated: {
      text: '最后更新于',
      formatOptions: {
        dateStyle: 'short',
        timeStyle: 'short',
      },
    },

    returnToTopLabel: '返回顶部',
    sidebarMenuLabel: '文档目录',
    darkModeSwitchLabel: '外观主题',
    lightModeSwitchTitle: '切换浅色模式',
    darkModeSwitchTitle: '切换深色盛典模式',

    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索文档',
            buttonAriaLabel: '搜索文档',
          },
          modal: {
            noResultsText: '未找到相关内容',
            resetButtonTitle: '清除查询条件',
            footer: {
              selectText: '选择',
              navigateText: '切换',
              closeText: '关闭',
            },
          },
        },
      },
    },

    footer: {
      message: '纯本地离线 · 零云端依赖 · 开源桌面盛典互动引擎',
      copyright: 'Copyright © 2026 LAN Raffle Interactive Engine',
    },
  },
})
