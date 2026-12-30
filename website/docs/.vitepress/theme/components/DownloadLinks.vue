<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import {
  DEFAULT_VERSION,
  GITHUB_RELEASES_URL,
  buildDefaultDownloadBundle,
  fetchLatestDownloadBundle,
  type DownloadAssetsBundle,
} from '../utils/releases'

type DetectedPlatform = 'macArm64' | 'macX64' | 'winX64' | 'other'

interface PlatformItem {
  key: 'macArm64' | 'macX64' | 'winX64'
  os: 'mac' | 'win'
  title: string
  arch: string
  desc: string
  fileName: string
  sizeText: string
  downloadUrl: string
}

const bundle = ref<DownloadAssetsBundle>(buildDefaultDownloadBundle(DEFAULT_VERSION))
const detectedPlatform = ref<DetectedPlatform>('other')

const platformList = computed<PlatformItem[]>(() => [
  {
    key: 'macArm64',
    os: 'mac',
    title: 'macOS（Apple 芯片）',
    arch: 'M1 – M4',
    desc: '适用于 2020 年以后新款 Mac，拖入应用程序即用',
    fileName: bundle.value.platforms.macArm64.fileName,
    sizeText: bundle.value.platforms.macArm64.sizeText,
    downloadUrl: bundle.value.platforms.macArm64.acceleratedUrl,
  },
  {
    key: 'macX64',
    os: 'mac',
    title: 'macOS（Intel 芯片）',
    arch: 'x64',
    desc: '适用于早期 Intel 芯片 MacBook / iMac',
    fileName: bundle.value.platforms.macX64.fileName,
    sizeText: bundle.value.platforms.macX64.sizeText,
    downloadUrl: bundle.value.platforms.macX64.acceleratedUrl,
  },
  {
    key: 'winX64',
    os: 'win',
    title: 'Windows 10 / 11',
    arch: '64 位',
    desc: '适用于主流 Windows 电脑，双击向导一键安装',
    fileName: bundle.value.platforms.winX64.fileName,
    sizeText: bundle.value.platforms.winX64.sizeText,
    downloadUrl: bundle.value.platforms.winX64.acceleratedUrl,
  },
])

onMounted(async () => {
  // 仅在浏览器端检测访客操作系统，避免影响 VitePress SSR
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent.toLowerCase() : ''
  const isIos = /iphone|ipad|ipod/.test(ua)
  if (ua.includes('win')) {
    detectedPlatform.value = 'winX64'
  } else if (ua.includes('mac') && !isIos) {
    // 默认推荐 Apple Silicon（现代 Mac 主流），Intel 卡片紧邻其下方便选择
    detectedPlatform.value = 'macArm64'
  }

  bundle.value = await fetchLatestDownloadBundle()
})
</script>

<template>
  <div class="gala-dl-wrap">
    <div class="gala-dl-topbar">
      <div class="gala-dl-meta">
        <span class="gala-ver-badge">最新版本 v{{ bundle.version }}</span>
        <span class="gala-cdn-badge">国内高速直连</span>
      </div>
      <a
        :href="GITHUB_RELEASES_URL"
        target="_blank"
        rel="noopener noreferrer"
        class="gala-releases-all"
      >
        历史版本 ↗
      </a>
    </div>

    <div class="gala-dl-list">
      <div
        v-for="item in platformList"
        :key="item.key"
        class="gala-dl-row"
        :class="{ recommended: detectedPlatform === item.key }"
      >
        <div class="dl-row-main">
          <div class="dl-os-icon" aria-hidden="true">
            <!-- macOS 图标 -->
            <svg v-if="item.os === 'mac'" viewBox="0 0 24 24" fill="currentColor">
              <path
                d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.96 6.33c.67-.81 1.12-1.94 1-3.08-.96.04-2.13.64-2.82 1.45-.61.7-.114 1.85-.99 2.97 1.07.08 2.15-.53 2.81-1.34z"
              />
            </svg>
            <!-- Windows 图标 -->
            <svg v-else viewBox="0 0 24 24" fill="currentColor">
              <path
                d="M3 5.55 10.35 4.5v7.1H3V5.55zm0 12.9 7.35 1.05v-7.05H3v6zm8.25 1.18L21 21v-8.55h-9.75v7.18zm0-15.26v7.23H21V3l-9.75 1.37z"
              />
            </svg>
          </div>

          <div class="dl-row-info">
            <div class="dl-title-row">
              <h3>{{ item.title }}</h3>
              <span class="dl-arch">{{ item.arch }}</span>
              <span v-if="detectedPlatform === item.key" class="dl-rec">当前推荐</span>
            </div>
            <p class="dl-desc">{{ item.desc }}</p>
            <div class="dl-file-meta">
              <code>{{ item.fileName }}</code>
              <span v-if="item.sizeText" class="dl-size">{{ item.sizeText }}</span>
            </div>
          </div>
        </div>

        <div class="dl-row-action">
          <a
            :href="item.downloadUrl"
            class="dl-btn-primary"
            rel="noopener noreferrer"
          >
            <svg class="dl-btn-icon" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path stroke-linecap="round" stroke-linejoin="round" d="M10 3.5v9.5m0 0-3.5-3.5M10 13l3.5-3.5M4 16.5h12" />
            </svg>
            <span>立即下载</span>
          </a>
        </div>
      </div>
    </div>

    <p class="gala-dl-note">
      安装后可完全断网使用；联网时后台温和提醒更新，离线现场绝不打扰。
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
  gap: 10px;
  margin-bottom: 14px;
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

.gala-dl-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.gala-dl-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  padding: 18px 20px;
  border-radius: 16px;
  border: 1px solid var(--vp-c-divider);
  background: var(--gala-surface-card);
  transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease;
}

.gala-dl-row:hover {
  transform: translateY(-1px);
  border-color: var(--vp-c-brand-1);
}

.gala-dl-row.recommended {
  border-color: var(--vp-c-brand-1);
  background: linear-gradient(
    135deg,
    var(--vp-c-brand-soft) 0%,
    var(--gala-surface-card) 60%
  );
  box-shadow: 0 12px 32px rgba(184, 29, 72, 0.14);
}

.dl-row-main {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
  flex: 1;
}

.dl-os-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  flex-shrink: 0;
  background: var(--vp-c-bg-soft);
  border: 1px solid var(--vp-c-divider);
  color: var(--vp-c-brand-1);
}

.dl-os-icon svg {
  width: 22px;
  height: 22px;
}

.dl-row-info {
  min-width: 0;
  flex: 1;
}

.dl-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.dl-row-info h3 {
  margin: 0 !important;
  font-size: 16px;
  font-weight: 800;
  line-height: 1.3;
  color: var(--vp-c-text-1);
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

.dl-desc {
  margin: 4px 0 6px !important;
  font-size: 13px;
  line-height: 1.5;
  color: var(--vp-c-text-2);
}

.dl-file-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--vp-c-text-3);
}

.dl-file-meta code {
  font-size: 11.5px;
  padding: 1px 6px !important;
  border-radius: 5px;
  background: var(--vp-c-bg-soft) !important;
  color: var(--vp-c-text-2);
  word-break: break-all;
}

.dl-size {
  font-size: 11.5px;
  color: var(--vp-c-text-3);
  white-space: nowrap;
}

.dl-row-action {
  flex-shrink: 0;
}

.dl-btn-primary {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 128px;
  height: 40px;
  padding: 0 20px;
  border-radius: 999px;
  font-size: 13.5px;
  font-weight: 700;
  text-decoration: none !important;
  white-space: nowrap;
  background: linear-gradient(135deg, #f3c6b6 0%, #e49c87 100%);
  color: #2b0d12 !important;
  box-shadow: 0 8px 20px rgba(243, 198, 182, 0.2);
  transition: transform 0.18s ease, box-shadow 0.18s ease, opacity 0.18s ease;
}

.dl-btn-primary:hover {
  transform: translateY(-1px);
  box-shadow: 0 10px 24px rgba(243, 198, 182, 0.3);
}

:root:not(.dark) .dl-btn-primary {
  background: linear-gradient(135deg, #c81d4e 0%, #971439 100%);
  color: #fff8f5 !important;
  box-shadow: 0 8px 20px rgba(184, 29, 72, 0.24);
}

:root:not(.dark) .dl-btn-primary:hover {
  box-shadow: 0 10px 24px rgba(184, 29, 72, 0.34);
}

.dl-btn-icon {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
}

.gala-dl-note {
  margin: 14px 0 0 !important;
  font-size: 13px;
  line-height: 1.6;
  color: var(--vp-c-text-3);
}

@media (max-width: 640px) {
  .gala-dl-row {
    flex-direction: column;
    align-items: stretch;
    gap: 14px;
    padding: 16px;
  }

  .dl-row-main {
    align-items: flex-start;
  }

  .dl-btn-primary {
    width: 100%;
  }
}
</style>
