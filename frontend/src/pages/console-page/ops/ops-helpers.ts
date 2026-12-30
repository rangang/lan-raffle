import type { CustomBrandingConfig } from '@/types/domain'

export interface MediaListItem {
  filename: string
  category: 'image' | 'audio'
  sizeBytes: number
  url: string
}

export const DEFAULT_CUSTOM_CONFIG: CustomBrandingConfig = {
  subtitle: '',
  logo_url: null,
  stage_bg_url: null,
  stage_bg_opacity: 0.45,
  custom_primary_color: null,
  mobile_welcome_text: '欢迎参与现场互动',
  qr_guide_text: '扫码加入现场奖池',
  bgm_audio_url: null,
  fanfare_audio_url: null,
  sfx_audio_url: null,
  custom_blocked_words: [],
}

/**
 * 格式化文件字节数为易读的 KB / MB 文本
 * @param bytes 文件字节数
 * @returns 格式化后的大小字符串
 */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
