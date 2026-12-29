<script setup lang="ts">
import { onMounted, ref } from 'vue'
import {
  ACCELERATED_BASE_URL,
  DEFAULT_VERSION,
  GITHUB_RELEASES_URL,
  buildDefaultDownloadBundle,
  fetchLatestDownloadBundle,
  type DownloadAssetsBundle,
} from '../utils/releases'

type DetectedPlatform = 'macArm64' | 'macX64' | 'winX64' | 'other'

const bundle = ref<DownloadAssetsBundle>(buildDefaultDownloadBundle(DEFAULT_VERSION))
const detectedPlatform = ref<DetectedPlatform>('other')

onMounted(async () => {
  // 仅在浏览器端检测访客操作系统，避免影响 VitePress SSR
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : ''
  const isIos = /iphone|ipad|ipod/.test(ua)
  if (ua.includes('win')) {
    detectedPlatform.value = 'winX64'
  } else if (ua.includes('mac') && !isIos) {
    // 默认推荐 Apple Silicon（现代 Mac 主流），Intel 卡片紧邻其旁方便选择
    detectedPlatform.value = 'macArm64'
  }

  bundle.value = await fetchLatestDownloadBundle()
})
</script>

<template>
  <div class="gala-dl-wrap">
    <div class="gala-dl-topbar">
      <div class="gala-dl-meta">
        <span class="gala-ver-badge">最新版本：v{{ bundle.version }}</span>
        <span class="gala-cdn-badge">国内加速通道：{{ ACCELERATED_BASE_URL.replace(/^https?:\/\//, '') }}</span>
      </div>
      <a
        :href="GITHUB_RELEASES_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="gala-releases-all"
      >
        查看全部历史版本（GitHub Releases）↗
      </a>
    </div>

    <div class="gala-dl-grid">
      <!-- macOS Apple Silicon -->
      <div class="gala-dl-card" :class="{ recommended: detectedPlatform === 'macArm64' }">
        <div class="dl-card-head">
          <div class="dl-title-row">
            <h3>macOS（Apple Silicon）</h3>
            <span class="dl-arch">M1 / M2 / M3 / M4</span>
            <span v-if="detectedPlatform === 'macArm64'" class="dl-rec">当前设备推荐</span>
          </div>
          <p>原生 ARM64 架构 DMG 安装包，内置离线边车与 Retina 双屏投放</p>
        </div>

        <div class="dl-file-box">
          <code>{{ bundle.platforms.macArm64.fileName }}</code>
          <span v-if="bundle.platforms.macArm64.sizeText" class="dl-size">
            {{ bundle.platforms.macArm64.sizeText }}
          </span>
        </div>

        <div class="dl-actions">
          <a
            :href="bundle.platforms.macArm64.acceleratedUrl"
            class="dl-btn dl-btn-primary"
            rel="noopener noreferrer"
          >
            ⚡ 国内加速下载
          </a>
          <a
            :href="bundle.platforms.macArm64.githubUrl"
            class="dl-btn dl-btn-secondary"
            rel="noopener noreferrer"
          >
            GitHub 直连
          </a>
        </div>
      </div>

      <!-- macOS Intel -->
      <div class="gala-dl-card">
        <div class="dl-card-head">
          <div class="dl-title-row">
            <h3>macOS（Intel 芯片）</h3>
            <span class="dl-arch">x86_64</span>
          </div>
          <p>适用于 Intel 处理器旧款 MacBook / iMac，同样开箱即用</p>
        </div>

        <div class="dl-file-box">
          <code>{{ bundle.platforms.macX64.fileName }}</code>
          <span v-if="bundle.platforms.macX64.sizeText" class="dl-size">
            {{ bundle.platforms.macX64.sizeText }}
          </span>
        </div>

        <div class="dl-actions">
          <a
            :href="bundle.platforms.macX64.acceleratedUrl"
            class="dl-btn dl-btn-primary"
            rel="noopener noreferrer"
          >
            ⚡ 国内加速下载
          </a>
          <a
            :href="bundle.platforms.macX64.githubUrl"
            class="dl-btn dl-btn-secondary"
            rel="noopener noreferrer"
          >
            GitHub 直连
          </a>
        </div>
      </div>

      <!-- Windows x64 -->
      <div class="gala-dl-card" :class="{ recommended: detectedPlatform === 'winX64' }">
        <div class="dl-card-head">
          <div class="dl-title-row">
            <h3>Windows 10 / 11</h3>
            <span class="dl-arch">x64</span>
            <span v-if="detectedPlatform === 'winX64'" class="dl-rec">当前设备推荐</span>
          </div>
          <p>64 位桌面安装向导，内置 Python 独立边车与混合 DPI 扩展屏支持</p>
        </div>

        <div class="dl-file-box">
          <code>{{ bundle.platforms.winX64.fileName }}</code>
          <span v-if="bundle.platforms.winX64.sizeText" class="dl-size">
            {{ bundle.platforms.winX64.sizeText }}
          </span>
        </div>

        <div class="dl-actions">
          <a
            :href="bundle.platforms.winX64.acceleratedUrl"
            class="dl-btn dl-btn-primary"
            rel="noopener noreferrer"
          >
            ⚡ 国内加速下载
          </a>
          <a
            :href="bundle.platforms.winX64.githubUrl"
            class="dl-btn dl-btn-secondary"
            rel="noopener noreferrer"
          >
            GitHub 直连
          </a>
        </div>
      </div>
    </div>

    <p class="gala-dl-note">
      提示：桌面端内置「<strong>dl-raffle.ggbbx.cn</strong> 国内加速优先 + <strong>GitHub Releases</strong> 自动降级」双线路签名更新；在纯离线会场断网环境下静默跳过检查，绝不弹窗干扰演出。
    </p>
  </div>
</template>

<style scoped>
.gala-dl-wrap {
  margin: 22px 0 28px;
}

.gala-dl-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}

.gala-dl-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.gala-ver-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  background: var(--vp-c-brand-soft);
  color: var(--vp-c-brand-1);
  border: 1px solid var(--gala-border-glow);
}

.gala-cdn-badge {
  display: inline-flex;
  align-items: center;
  padding: 4px 11px;
  border-radius: 999px;
  font-size: 12px;
  color: var(--vp-c-text-2);
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  font-family: var(--vp-font-family-mono);
}

.gala-releases-all {
  font-size: 13px;
  font-weight: 600;
  color: var(--vp-c-brand-1);
  text-decoration: none;
}

.gala-releases-all:hover {
  text-decoration: underline;
}

.gala-dl-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px;
}

.gala-dl-card {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  border-radius: 18px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.gala-dl-card:hover {
  transform: translateY(-2px);
  border-color: var(--vp-c-brand-1);
}

.gala-dl-card.recommended {
  border-color: var(--vp-c-brand-1);
  box-shadow: 0 14px 36px rgba(184, 29, 72, 0.16);
}

.dl-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.dl-card-head h3 {
  margin: 0 !important;
  font-size: 16px;
  font-weight: 800;
  line-height: 1.3;
}

.dl-arch {
  font-size: 11px;
  font-weight: 600;
  padding: 1px 7px;
  border-radius: 6px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-text-2);
}

.dl-rec {
  font-size: 11px;
  font-weight: 700;
  padding: 2px 9px;
  border-radius: 999px;
  background: var(--vp-c-brand-1);
  color: #2b0d12;
}

:root:not(.dark) .dl-rec {
  color: #fff8f5;
}

.dl-card-head p {
  margin: 8px 0 0 !important;
  font-size: 13px;
  line-height: 1.55;
  color: var(--vp-c-text-2);
}

.dl-file-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 10px;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  min-width: 0;
}

.dl-file-box code {
  font-size: 11.5px;
  background: transparent !important;
  padding: 0 !important;
  color: var(--vp-c-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.dl-size {
  font-size: 11px;
  color: var(--vp-c-text-3);
  flex-shrink: 0;
}

.dl-actions {
  display: grid;
  grid-template-columns: 1.2fr 1fr;
  gap: 8px;
  margin-top: auto;
}

.dl-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 38px;
  padding: 0 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 700;
  text-decoration: none !important;
  white-space: nowrap;
  transition: transform 0.18s ease, border-color 0.18s ease, opacity 0.18s ease;
}

.dl-btn:hover {
  transform: translateY(-1px);
}

.dl-btn-primary {
  background: linear-gradient(135deg, #f3c6b6 0%, #e49c87 100%);
  color: #2b0d12 !important;
}

:root:not(.dark) .dl-btn-primary {
  background: linear-gradient(135deg, #c81d4e 0%, #971439 100%);
  color: #fff8f5 !important;
}

.dl-btn-secondary {
  border: 1px solid var(--vp-c-divider);
  background: var(--vp-c-bg-soft);
  color: var(--vp-c-text-1) !important;
}

.dl-btn-secondary:hover {
  border-color: var(--vp-c-brand-1);
  color: var(--vp-c-brand-1) !important;
}

.gala-dl-note {
  margin: 14px 0 0 !important;
  font-size: 13px;
  line-height: 1.65;
  color: var(--vp-c-text-3);
}

@media (max-width: 960px) {
  .gala-dl-grid {
    grid-template-columns: 1fr;
  }
}
</style>
