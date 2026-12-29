import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import DownloadLinks from './components/DownloadLinks.vue'
import HomeShowcase from './components/HomeShowcase.vue'
import ImageLightbox from './components/ImageLightbox.vue'
import './custom.css'

export default {
  extends: DefaultTheme,
  Layout() {
    return h(DefaultTheme.Layout, null, {
      'layout-bottom': () => h(ImageLightbox),
    })
  },
  enhanceApp({ app }) {
    app.component('HomeShowcase', HomeShowcase)
    app.component('DownloadLinks', DownloadLinks)
  },
} satisfies Theme
