import { defineConfig } from 'vitepress'

export default defineConfig({
  lang: 'zh-CN',
  title: '星河抽奖',
  titleTemplate: ':title | 星河抽奖',
  description:
    '无需外网、零费用、一台电脑即可撑起 500~1,000 人现场的盛典大屏抽奖与暖场互动工具，内置 6 大炫酷抽奖视觉、仪式感倒计时烟花与 6 款全场互动游戏。',
  base: '/',
  cleanUrls: true,
  lastUpdated: true,
  appearance: 'dark',

  head: [
    ['link', { rel: 'icon', type: 'image/png', href: '/logo.png' }],
    ['meta', { name: 'theme-color', content: '#14070b' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:url', content: 'https://raffle.ggbbx.cn/' }],
    ['meta', { property: 'og:title', content: '星河抽奖 · 无需外网的现场大屏抽奖与互动工具' }],
    [
      'meta',
      {
        property: 'og:description',
        content:
          '一台电脑即可稳定承载 500~1,000 人扫码抽奖、玩转 6 款暖场游戏与 6 大炫酷大屏视觉，酒店断外网也能稳稳办好每一场盛典。',
      },
    ],
  ],

  themeConfig: {
    logo: '/logo.png',
    siteTitle: '星河抽奖',

    nav: [
      { text: '产品介绍', link: '/' },
      { text: '使用指南', link: '/guide/what-is-lan-raffle', activeMatch: '/guide/' },
      { text: '6 款互动游戏', link: '/games/interactive-games', activeMatch: '/games/' },
      { text: '现场保障与答疑', link: '/ops/venue-networking', activeMatch: '/ops/' },
      { text: '免费下载', link: '/download' },
    ],

    sidebar: {
      '/guide/': [
        {
          text: '快速认识',
          items: [
            { text: '产品亮点与适用场景', link: '/guide/what-is-lan-raffle' },
            { text: '5 分钟快速上手指南', link: '/guide/getting-started' },
          ],
        },
        {
          text: '功能使用手册',
          items: [
            { text: '大屏抽奖视觉与仪式倒计时', link: '/guide/stage-guide' },
            { text: '主持人导播台操作手册', link: '/guide/console-guide' },
            { text: '观众手机参与与防伪领奖', link: '/guide/mobile-and-redemption' },
            { text: '品牌定制、音乐与主题皮肤', link: '/guide/custom-studio' },
          ],
        },
        {
          text: '更多玩法与准备',
          items: [
            { text: '6 款暖场互动游戏指南', link: '/games/interactive-games' },
            { text: '大型活动现场准备清单', link: '/ops/venue-networking' },
          ],
        },
      ],
      '/games/': [
        {
          text: '暖场互动玩法',
          items: [{ text: '6 款暖场互动游戏指南', link: '/games/interactive-games' }],
        },
        {
          text: '配合使用',
          items: [
            { text: '主持人导播台操作手册', link: '/guide/console-guide' },
            { text: '观众手机参与与防伪领奖', link: '/guide/mobile-and-redemption' },
          ],
        },
      ],
      '/ops/': [
        {
          text: '活动现场安心保障',
          items: [
            { text: '大型活动现场准备清单', link: '/ops/venue-networking' },
            { text: '开场模拟演练、断电恢复与报表导出', link: '/ops/stress-test-and-export' },
            { text: '活动现场常见问题解答', link: '/ops/faq' },
          ],
        },
      ],
    },

    outline: {
      level: [2, 3],
      label: '本页目录',
    },

    docFooter: {
      prev: '上一篇',
      next: '下一篇',
    },

    lastUpdated: {
      text: '更新于',
      formatOptions: {
        dateStyle: 'short',
        timeStyle: 'short',
      },
    },

    returnToTopLabel: '返回顶部',
    sidebarMenuLabel: '使用目录',
    darkModeSwitchLabel: '页面外观',
    lightModeSwitchTitle: '切换浅色阅读模式',
    darkModeSwitchTitle: '切换深色盛典模式',

    search: {
      provider: 'local',
      options: {
        translations: {
          button: {
            buttonText: '搜索使用帮助',
            buttonAriaLabel: '搜索使用帮助',
          },
          modal: {
            noResultsText: '没有找到相关内容，换个关键词试试',
            resetButtonTitle: '清空搜索',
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
      message: '星河抽奖 · 无需外网 · 免费好用的现场大屏抽奖与暖场互动工具',
      copyright: 'Copyright © 2026 星河抽奖',
    },
  },
})
