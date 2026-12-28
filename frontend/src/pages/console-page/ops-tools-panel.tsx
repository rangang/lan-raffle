import { type ChangeEvent, type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import {
  LATEST_RELEASE_PAGE_URL,
  RELEASES_URL,
  type AppUpdaterState,
} from '../../hooks/use-app-updater'
import { useStageAudio } from '../../hooks/use-stage-audio'
import { requestJson, uploadMediaAsset } from '../../services/api-client'
import type { BenchmarkReport, CustomBrandingConfig } from '../../types/domain'
import {
  applyThemeSkin,
  loadSavedThemeSkin,
  subscribeThemeSkinSync,
  type ThemeSkin,
} from '../../utils/theme-skin'

interface MediaListItem {
  filename: string
  category: 'image' | 'audio'
  sizeBytes: number
  url: string
}

interface RawMediaListItem {
  filename: string
  category?: string
  media_type?: string
  type?: string
  size_bytes?: number
  size?: number
  url?: string
}

/**
 * 格式化文件字节数为易读的 KB / MB 文本
 * @param bytes 文件字节数
 * @returns 格式化后的大小字符串
 */
function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

/**
 * 判断媒体条目分类（图片或音频）
 * @param raw 后端返回的媒体记录
 * @returns 归一化后的分类
 */
function resolveMediaCategory(raw: RawMediaListItem): 'image' | 'audio' {
  const hint = (raw.category || raw.media_type || raw.type || '').toLowerCase()
  if (hint.includes('audio')) return 'audio'
  if (hint.includes('image')) return 'image'
  const lowerName = raw.filename.toLowerCase()
  if (/\.(mp3|wav|ogg|m4a|aac|flac)$/.test(lowerName)) return 'audio'
  return 'image'
}

interface OpsToolsPanelProps {
  customConfig?: CustomBrandingConfig
  isActive?: boolean
  updater: AppUpdaterState
  updateSectionRef?: RefObject<HTMLElement | null>
  onRefresh: () => Promise<void>
}

interface ThemeSkinOption {
  id: ThemeSkin
  name: string
  subtitle: string
  swatches: [string, string, string]
}

const DEFAULT_CUSTOM_CONFIG: CustomBrandingConfig = {
  subtitle: 'GALA LAN INTERACTIVE RAFFLE SYSTEM · STAGE LED',
  logo_url: null,
  stage_bg_url: null,
  stage_bg_opacity: 0.45,
  custom_primary_color: null,
  mobile_welcome_text: '免安装直连局域网 · 入池后锁屏熄屏资格永久保留',
  qr_guide_text: '连入无外网 Wi-Fi 提示无法上网时，请选择【保持连接】',
  bgm_audio_url: null,
  fanfare_audio_url: null,
  sfx_audio_url: null,
  custom_blocked_words: [],
}

const THEME_OPTIONS: ThemeSkinOption[] = [
  {
    id: 'crimson',
    name: '绛红丝绒 · 摩登晚宴',
    subtitle: '变体 B（默认）· 玫瑰香槟金与深红丝绒聚光灯',
    swatches: ['#14070B', '#F3C6B6', '#F5D0A9'],
  },
  {
    id: 'aurora',
    name: '暗夜极光 · 赛博盛典',
    subtitle: '变体 A · 深空玄黑、极光冰青与电光紫氛围',
    swatches: ['#060913', '#67E8F9', '#A78BFA'],
  },
  {
    id: 'liquid',
    name: '液态钛银 · 空间玻璃',
    subtitle: '变体 C · 深石墨底、液态银白与冰蓝折射光晕',
    swatches: ['#0E1117', '#E2E8F0', '#7DD3FC'],
  },
]

const VIRTUAL_USER_OPTIONS = [200, 500, 1000] as const

type UploadSlotKey = 'logo' | 'stageBg' | 'bgm' | 'fanfare' | 'sfx'

/**
 * 从媒体相对 URL 中提取可读文件名，便于展示已上传音频或图片标识
 * @param url 媒体资源路径
 * @returns 文件名
 */
function extractMediaFileName(url?: string | null): string {
  if (!url) return ''
  const parts = url.split('/')
  return parts[parts.length - 1] || url
}

/**
 * 格式化 Release 发布日期为本地易读文本
 * @param raw ISO 日期字符串
 * @returns 格式化后的日期时间
 */
function formatReleaseDate(raw?: string | null): string {
  if (!raw) return '刚刚发布'
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
}

/**
 * 计算更新下载进度百分比（0~100）
 * @param downloaded 已下载字节数
 * @param total 总字节数
 * @param explicitPercent Rust 端直接上报的百分比
 * @returns 归一化百分比（未知总大小时返回 null）
 */
function resolveProgressPercent(
  downloaded: number,
  total?: number | null,
  explicitPercent?: number | null,
): number | null {
  if (typeof explicitPercent === 'number' && Number.isFinite(explicitPercent)) {
    return Math.max(0, Math.min(100, Math.round(explicitPercent)))
  }
  if (typeof total === 'number' && total > 0) {
    return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)))
  }
  return null
}

/**
 * 导播台「主题·压测与复盘」运维与全维度自定义工作台
 * 涵盖品牌视觉/图片/音乐/规则自定义、三套皮肤一键同步、分轨音效试听、千人协程压测器、全景 Excel 导出与软件自动更新
 * @param props 当前场次自定义配置、更新器状态与刷新回调
 * @returns 运维与自定义工作台面板
 */
export function OpsToolsPanel({
  customConfig,
  isActive = true,
  updater,
  updateSectionRef,
  onRefresh,
}: OpsToolsPanelProps) {
  const [currentSkin, setCurrentSkin] = useState<ThemeSkin>(() => loadSavedThemeSkin())

  // 全维度自定义表单状态
  const [subtitle, setSubtitle] = useState<string>(
    customConfig?.subtitle ?? DEFAULT_CUSTOM_CONFIG.subtitle,
  )
  const [logoUrl, setLogoUrl] = useState<string | null>(customConfig?.logo_url ?? null)
  const [stageBgUrl, setStageBgUrl] = useState<string | null>(customConfig?.stage_bg_url ?? null)
  const [stageBgOpacity, setStageBgOpacity] = useState<number>(
    customConfig?.stage_bg_opacity ?? DEFAULT_CUSTOM_CONFIG.stage_bg_opacity,
  )
  const [customPrimaryColor, setCustomPrimaryColor] = useState<string | null>(
    customConfig?.custom_primary_color ?? null,
  )
  const [mobileWelcomeText, setMobileWelcomeText] = useState<string>(
    customConfig?.mobile_welcome_text ?? DEFAULT_CUSTOM_CONFIG.mobile_welcome_text,
  )
  const [qrGuideText, setQrGuideText] = useState<string>(
    customConfig?.qr_guide_text ?? DEFAULT_CUSTOM_CONFIG.qr_guide_text,
  )
  const [bgmAudioUrl, setBgmAudioUrl] = useState<string | null>(
    customConfig?.bgm_audio_url ?? null,
  )
  const [fanfareAudioUrl, setFanfareAudioUrl] = useState<string | null>(
    customConfig?.fanfare_audio_url ?? null,
  )
  const [sfxAudioUrl, setSfxAudioUrl] = useState<string | null>(
    customConfig?.sfx_audio_url ?? null,
  )
  const [blockedWordsInput, setBlockedWordsInput] = useState<string>(
    (customConfig?.custom_blocked_words ?? []).join(', '),
  )
  const [uploadingSlot, setUploadingSlot] = useState<UploadSlotKey | null>(null)
  const [savingCustom, setSavingCustom] = useState<boolean>(false)
  const [customNotice, setCustomNotice] = useState<string>('')
  const [customError, setCustomError] = useState<string>('')

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const stageBgInputRef = useRef<HTMLInputElement | null>(null)
  const bgmInputRef = useRef<HTMLInputElement | null>(null)
  const fanfareInputRef = useRef<HTMLInputElement | null>(null)
  const sfxInputRef = useRef<HTMLInputElement | null>(null)
  const syncedConfigKeyRef = useRef<string>('')

  // 压测、媒体清理与报表导出状态
  const [mediaList, setMediaList] = useState<MediaListItem[]>([])
  const [mediaLoading, setMediaLoading] = useState<boolean>(false)
  const [mediaNotice, setMediaNotice] = useState<string>('')
  const [mediaError, setMediaError] = useState<string>('')
  const [deletingMediaName, setDeletingMediaName] = useState<string | null>(null)
  const [virtualUsers, setVirtualUsers] = useState<number>(1000)
  const [benchmarkLoading, setBenchmarkLoading] = useState<boolean>(false)
  const [benchmarkError, setBenchmarkError] = useState<string>('')
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReport | null>(null)
  const [exportLoading, setExportLoading] = useState<boolean>(false)
  const [exportMessage, setExportMessage] = useState<string>('')

  // NOTE: 实时将三轨自定义音频 URL 透传至 useStageAudio，导播上传后无需保存即可在下方直接试听
  const {
    masterMuted,
    bgmVolume,
    fanfareVolume,
    sfxVolume,
    ambientRunning,
    toggleMasterMuted,
    setBgmVolume,
    setFanfareVolume,
    setSfxVolume,
    playFanfare,
    playCueSfx,
    toggleAmbientPulse,
  } = useStageAudio(false, {
    bgmUrl: bgmAudioUrl,
    fanfareUrl: fanfareAudioUrl,
    sfxUrl: sfxAudioUrl,
  })

  // NOTE: 仅在服务端下发的 customConfig 真正变化时回填表单，避免 WebSocket 高频推送覆盖导播正在编辑的内容
  useEffect(() => {
    if (!customConfig) return
    const nextKey = JSON.stringify(customConfig)
    if (nextKey === syncedConfigKeyRef.current) return
    syncedConfigKeyRef.current = nextKey
    setSubtitle(customConfig.subtitle)
    setLogoUrl(customConfig.logo_url ?? null)
    setStageBgUrl(customConfig.stage_bg_url ?? null)
    setStageBgOpacity(customConfig.stage_bg_opacity)
    setCustomPrimaryColor(customConfig.custom_primary_color ?? null)
    setMobileWelcomeText(customConfig.mobile_welcome_text)
    setQrGuideText(customConfig.qr_guide_text)
    setBgmAudioUrl(customConfig.bgm_audio_url ?? null)
    setFanfareAudioUrl(customConfig.fanfare_audio_url ?? null)
    setSfxAudioUrl(customConfig.sfx_audio_url ?? null)
    setBlockedWordsInput((customConfig.custom_blocked_words ?? []).join(', '))
  }, [customConfig])

  const loadMediaList = useCallback(async () => {
    setMediaLoading(true)
    setMediaError('')
    try {
      const res = await requestJson<
        RawMediaListItem[] | { items?: RawMediaListItem[]; files?: RawMediaListItem[] }
      >('/api/v1/admin/media/list')
      const rawItems = Array.isArray(res) ? res : (res.items ?? res.files ?? [])
      setMediaList(
        rawItems.map((item) => ({
          filename: item.filename,
          category: resolveMediaCategory(item),
          sizeBytes: Number(item.size_bytes ?? item.size ?? 0),
          url: item.url || `/media/${encodeURIComponent(item.filename)}`,
        })),
      )
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : '拉取已上传媒体列表失败')
    } finally {
      setMediaLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isActive) {
      void loadMediaList()
    }
  }, [isActive, loadMediaList])

  const handleDeleteMedia = async (item: MediaListItem) => {
    if (deletingMediaName !== null) return
    if (!window.confirm(`确认删除已上传的媒体文件「${item.filename}」？若正在被配置引用请先替换。`)) {
      return
    }
    setDeletingMediaName(item.filename)
    setMediaNotice('')
    setMediaError('')
    try {
      await requestJson(`/api/v1/admin/media/${encodeURIComponent(item.filename)}`, {
        method: 'DELETE',
      })
      setMediaNotice(`已删除媒体文件：${item.filename}`)
      await loadMediaList()
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : '删除媒体文件失败')
    } finally {
      setDeletingMediaName(null)
    }
  }

  useEffect(() => {
    return subscribeThemeSkinSync((skin) => {
      setCurrentSkin(skin)
    })
  }, [])

  const handleSelectSkin = (skin: ThemeSkin) => {
    setCurrentSkin(skin)
    applyThemeSkin(skin)
  }

  const handleMediaUpload = async (
    slot: UploadSlotKey,
    category: 'image' | 'audio',
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingSlot(slot)
    setCustomNotice('')
    setCustomError('')
    try {
      const uploaded = await uploadMediaAsset(file, category)
      if (slot === 'logo') setLogoUrl(uploaded.url)
      else if (slot === 'stageBg') setStageBgUrl(uploaded.url)
      else if (slot === 'bgm') setBgmAudioUrl(uploaded.url)
      else if (slot === 'fanfare') setFanfareAudioUrl(uploaded.url)
      else if (slot === 'sfx') setSfxAudioUrl(uploaded.url)
      setCustomNotice(`已上传 ${uploaded.filename}，点击底部「保存全部自定义」后立即同步至大屏与手机端`)
      void loadMediaList()
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : '上传自定义媒体资源失败')
    } finally {
      setUploadingSlot(null)
    }
  }

  const handleSaveCustomConfig = async () => {
    if (savingCustom) return
    setSavingCustom(true)
    setCustomNotice('')
    setCustomError('')
    try {
      const parsedWords = Array.from(
        new Set(
          blockedWordsInput
            .split(/[,，]/)
            .map((word) => word.trim())
            .filter(Boolean),
        ),
      )
      const payload: CustomBrandingConfig = {
        subtitle: subtitle.trim() || DEFAULT_CUSTOM_CONFIG.subtitle,
        logo_url: logoUrl || null,
        stage_bg_url: stageBgUrl || null,
        stage_bg_opacity: Math.max(0, Math.min(0.95, Number(stageBgOpacity) || 0)),
        custom_primary_color: customPrimaryColor || null,
        mobile_welcome_text:
          mobileWelcomeText.trim() || DEFAULT_CUSTOM_CONFIG.mobile_welcome_text,
        qr_guide_text: qrGuideText.trim() || DEFAULT_CUSTOM_CONFIG.qr_guide_text,
        bgm_audio_url: bgmAudioUrl || null,
        fanfare_audio_url: fanfareAudioUrl || null,
        sfx_audio_url: sfxAudioUrl || null,
        custom_blocked_words: parsedWords,
      }
      await requestJson('/api/v1/admin/custom-config', {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      syncedConfigKeyRef.current = JSON.stringify(payload)
      setBlockedWordsInput(parsedWords.join(', '))
      await onRefresh()
      setCustomNotice('已保存全部自定义配置，大屏与手机端视觉、音效与屏蔽词库已实时同步')
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : '保存自定义配置失败')
    } finally {
      setSavingCustom(false)
    }
  }

  const handleResetCustomDefaults = async () => {
    if (savingCustom) return
    if (!window.confirm('确认恢复出厂默认视觉、文案、三轨音效与敏感词配置？')) {
      return
    }
    setSavingCustom(true)
    setCustomNotice('')
    setCustomError('')
    try {
      await requestJson('/api/v1/admin/custom-config', {
        method: 'PUT',
        body: JSON.stringify(DEFAULT_CUSTOM_CONFIG),
      })
      syncedConfigKeyRef.current = JSON.stringify(DEFAULT_CUSTOM_CONFIG)
      setSubtitle(DEFAULT_CUSTOM_CONFIG.subtitle)
      setLogoUrl(null)
      setStageBgUrl(null)
      setStageBgOpacity(DEFAULT_CUSTOM_CONFIG.stage_bg_opacity)
      setCustomPrimaryColor(null)
      setMobileWelcomeText(DEFAULT_CUSTOM_CONFIG.mobile_welcome_text)
      setQrGuideText(DEFAULT_CUSTOM_CONFIG.qr_guide_text)
      setBgmAudioUrl(null)
      setFanfareAudioUrl(null)
      setSfxAudioUrl(null)
      setBlockedWordsInput('')
      await onRefresh()
      setCustomNotice('已恢复出厂默认视觉与音效配置，并实时同步三端')
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : '恢复出厂默认失败')
    } finally {
      setSavingCustom(false)
    }
  }

  const handleRunBenchmark = async () => {
    if (benchmarkLoading) return
    setBenchmarkLoading(true)
    setBenchmarkError('')
    try {
      const report = await requestJson<BenchmarkReport>('/api/v1/admin/system/benchmark', {
        method: 'POST',
        body: JSON.stringify({
          virtual_users: virtualUsers,
          rounds_per_user: 3,
        }),
      })
      setBenchmarkReport(report)
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : '压测执行失败，请检查后端状态')
    } finally {
      setBenchmarkLoading(false)
    }
  }

  const handleExportExcel = async () => {
    if (exportLoading) return
    setExportLoading(true)
    setExportMessage('')
    try {
      const response = await fetch('/api/v1/admin/reports/export', {
        method: 'GET',
        credentials: 'include',
      })
      if (!response.ok) {
        throw new Error(`导出失败（HTTP ${response.status}）`)
      }
      const blob = await response.blob()
      const downloadUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      try {
        anchor.href = downloadUrl
        anchor.download = 'lan_raffle_report.xlsx'
        document.body.appendChild(anchor)
        anchor.click()
      } finally {
        anchor.remove()
        // NOTE: 延迟 1 秒回收 Blob URL，兼容 macOS Safari 异步接管文件下载流
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
      setExportMessage('已生成并开始下载 lan_raffle_report.xlsx')
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : '导出复盘报表失败')
    } finally {
      setExportLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 区块 1：品牌视觉、图片、音乐与规则全维度自定义中心 */}
      <section className="velvet-rim-card" style={{ padding: 20, borderRadius: 14 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            marginBottom: 16,
          }}
        >
          <div>
            <h3 className="champagne-text" style={{ fontSize: 16, fontWeight: 800 }}>
              1. 品牌视觉、图片、音乐与规则全维度自定义中心
            </h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 3 }}>
              100% 本地离线托管，自由上传企业 Logo、大屏背景图、三轨音轨与本场敏感词，保存后一键热同步大屏与全场手机
            </p>
          </div>
          <span className="pill-badge mono" style={{ fontSize: 11, flexShrink: 0 }}>
            CUSTOM STUDIO
          </span>
        </div>

        {/* 1.1 品牌图片上传 */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          {/* 品牌 Logo */}
          <div className="velvet-surface" style={{ padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>品牌 Logo（大屏顶栏 &amp; 手机端）</div>
            <input
              ref={logoInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleMediaUpload('logo', 'image', e)}
              style={{ display: 'none' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt="品牌 Logo 预览"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 10,
                    objectFit: 'contain',
                    background: 'rgba(20, 7, 11, 0.7)',
                    border: '1px solid rgba(243, 198, 182, 0.35)',
                    padding: 4,
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 10,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 11,
                    color: 'var(--on-surface-variant)',
                    background: 'rgba(20, 7, 11, 0.55)',
                    border: '1px dashed rgba(243, 198, 182, 0.25)',
                  }}
                >
                  无 Logo
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => logoInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                >
                  {uploadingSlot === 'logo' ? '上传中...' : logoUrl ? '更换 Logo' : '上传品牌 Logo'}
                </button>
                {logoUrl && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl(null)}
                    className="btn btn-ghost"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                  >
                    清除 Logo
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* 大屏背景图 + 暗幕透明度 */}
          <div className="velvet-surface" style={{ padding: 14, borderRadius: 12 }}>
            <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>大屏自定义背景图 &amp; 暗幕遮罩</div>
            <input
              ref={stageBgInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => void handleMediaUpload('stageBg', 'image', e)}
              style={{ display: 'none' }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              {stageBgUrl ? (
                <img
                  src={stageBgUrl}
                  alt="大屏背景图预览"
                  style={{
                    width: 64,
                    height: 40,
                    borderRadius: 8,
                    objectFit: 'cover',
                    border: '1px solid rgba(243, 198, 182, 0.35)',
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 64,
                    height: 40,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: 11,
                    color: 'var(--on-surface-variant)',
                    background: 'rgba(20, 7, 11, 0.55)',
                    border: '1px dashed rgba(243, 198, 182, 0.25)',
                  }}
                >
                  默认底纹
                </div>
              )}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => stageBgInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                >
                  {uploadingSlot === 'stageBg'
                    ? '上传中...'
                    : stageBgUrl
                      ? '更换背景图'
                      : '上传大屏背景图'}
                </button>
                {stageBgUrl && (
                  <button
                    type="button"
                    onClick={() => setStageBgUrl(null)}
                    className="btn btn-ghost"
                    style={{ padding: '6px 10px', fontSize: 12 }}
                  >
                    清除背景图
                  </button>
                )}
              </div>
            </div>

            <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
              <span style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--on-surface-variant)' }}>
                <span>背景暗幕遮罩透明度（保障文字清晰度）</span>
                <strong className="mono" style={{ color: 'var(--on-surface)' }}>
                  {Math.round(stageBgOpacity * 100)}%
                </strong>
              </span>
              <input
                type="range"
                min={0}
                max={95}
                value={Math.round(stageBgOpacity * 100)}
                onChange={(e) => setStageBgOpacity(Number(e.target.value) / 100)}
                style={{ padding: 0 }}
              />
            </label>
          </div>
        </div>

        {/* 1.2 自定义文案与品牌主色 */}
        <div
          className="velvet-surface"
          style={{
            padding: 14,
            borderRadius: 12,
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
            gap: 12,
            marginBottom: 14,
          }}
        >
          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>大屏副标题</span>
            <input
              value={subtitle}
              maxLength={120}
              onChange={(e) => setSubtitle(e.target.value)}
              placeholder="例如：2026 年度品牌盛典 · 荣耀之夜"
            />
          </label>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>品牌主色覆写（留空沿用当前主题色）</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="color"
                value={customPrimaryColor || '#F3C6B6'}
                onChange={(e) => setCustomPrimaryColor(e.target.value.toUpperCase())}
                style={{
                  width: 42,
                  height: 36,
                  padding: 2,
                  cursor: 'pointer',
                  background: 'transparent',
                }}
              />
              <span className="mono" style={{ fontSize: 12, color: 'var(--on-surface)' }}>
                {customPrimaryColor ? customPrimaryColor : '默认皮肤主色'}
              </span>
              <button
                type="button"
                disabled={!customPrimaryColor}
                onClick={() => setCustomPrimaryColor(null)}
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 12, marginLeft: 'auto' }}
              >
                恢复默认主题色
              </button>
            </div>
          </div>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>手机端欢迎引导语</span>
            <input
              value={mobileWelcomeText}
              maxLength={120}
              onChange={(e) => setMobileWelcomeText(e.target.value)}
              placeholder="手机入池页副标题引导文案"
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>大屏扫码卡片引导语</span>
            <input
              value={qrGuideText}
              maxLength={120}
              onChange={(e) => setQrGuideText(e.target.value)}
              placeholder="大屏右下角扫码卡片底部提示"
            />
          </label>
        </div>

        {/* 1.3 自定义音乐与三轨音效上传 */}
        <div
          className="velvet-surface"
          style={{
            padding: 14,
            borderRadius: 12,
            marginBottom: 14,
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
            自定义背景音乐与三轨音效（MP3 / WAV / OGG / M4A，上传后可在下方控台直接试听）
          </div>
          <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 10 }}>
            未上传或清除音轨时，自动无缝使用内置 Web Audio 合成音效
          </div>

          <input
            ref={bgmInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleMediaUpload('bgm', 'audio', e)}
            style={{ display: 'none' }}
          />
          <input
            ref={fanfareInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleMediaUpload('fanfare', 'audio', e)}
            style={{ display: 'none' }}
          />
          <input
            ref={sfxInputRef}
            type="file"
            accept="audio/*"
            onChange={(e) => void handleMediaUpload('sfx', 'audio', e)}
            style={{ display: 'none' }}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
            {/* 背景音乐 BGM */}
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'rgba(20, 7, 11, 0.45)',
                border: '1px solid rgba(74, 35, 45, 0.5)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700 }}>背景音乐 BGM</div>
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: bgmAudioUrl ? 'var(--secondary)' : 'var(--on-surface-variant)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={bgmAudioUrl ? extractMediaFileName(bgmAudioUrl) : '内置低频心跳脉冲'}
              >
                {bgmAudioUrl ? extractMediaFileName(bgmAudioUrl) : '默认：内置氛围脉冲'}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => bgmInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  {uploadingSlot === 'bgm' ? '上传中...' : '上传 BGM'}
                </button>
                {bgmAudioUrl && (
                  <button
                    type="button"
                    onClick={() => setBgmAudioUrl(null)}
                    className="btn btn-ghost"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            {/* 开奖礼花音效 */}
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'rgba(20, 7, 11, 0.45)',
                border: '1px solid rgba(74, 35, 45, 0.5)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700 }}>开奖礼花音效</div>
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: fanfareAudioUrl ? 'var(--secondary)' : 'var(--on-surface-variant)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={fanfareAudioUrl ? extractMediaFileName(fanfareAudioUrl) : '内置大三和弦琶音'}
              >
                {fanfareAudioUrl ? extractMediaFileName(fanfareAudioUrl) : '默认：内置礼花琶音'}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => fanfareInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  {uploadingSlot === 'fanfare' ? '上传中...' : '上传礼花'}
                </button>
                {fanfareAudioUrl && (
                  <button
                    type="button"
                    onClick={() => setFanfareAudioUrl(null)}
                    className="btn btn-ghost"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>

            {/* 游戏提示音效 */}
            <div
              style={{
                padding: 10,
                borderRadius: 10,
                background: 'rgba(20, 7, 11, 0.45)',
                border: '1px solid rgba(74, 35, 45, 0.5)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700 }}>游戏提示音效</div>
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: sfxAudioUrl ? 'var(--secondary)' : 'var(--on-surface-variant)',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={sfxAudioUrl ? extractMediaFileName(sfxAudioUrl) : '内置切场与哨音'}
              >
                {sfxAudioUrl ? extractMediaFileName(sfxAudioUrl) : '默认：内置提示哨音'}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => sfxInputRef.current?.click()}
                  className="btn btn-secondary"
                  style={{ padding: '4px 10px', fontSize: 11 }}
                >
                  {uploadingSlot === 'sfx' ? '上传中...' : '上传提示音'}
                </button>
                {sfxAudioUrl && (
                  <button
                    type="button"
                    onClick={() => setSfxAudioUrl(null)}
                    className="btn btn-ghost"
                    style={{ padding: '4px 8px', fontSize: 11 }}
                  >
                    清除
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 1.4 自定义本场敏感词库 */}
        <div className="velvet-surface" style={{ padding: 14, borderRadius: 12, marginBottom: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ fontWeight: 700, fontSize: 13 }}>自定义本场敏感词库（逗号分隔）</span>
            <input
              value={blockedWordsInput}
              onChange={(e) => setBlockedWordsInput(e.target.value)}
              placeholder="输入本场额外屏蔽词，用逗号分隔，例如：竞品名称, 敏感代号, 禁发词"
            />
            <span style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
              保存后实时追加至内置风控词典，立即拦截观众入池昵称与星光弹幕内容
            </span>
          </label>
        </div>

        {customError && (
          <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 10 }}>{customError}</div>
        )}
        {customNotice && (
          <div style={{ fontSize: 12, color: 'var(--secondary)', marginBottom: 10 }}>{customNotice}</div>
        )}

        {/* 底部保存与恢复出厂操作条 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10 }}>
          <button
            type="button"
            disabled={savingCustom || uploadingSlot !== null}
            onClick={() => void handleResetCustomDefaults()}
            className="btn btn-secondary"
          >
            恢复出厂默认视觉与音效
          </button>
          <button
            type="button"
            disabled={savingCustom || uploadingSlot !== null}
            onClick={() => void handleSaveCustomConfig()}
            className="btn btn-primary"
          >
            {savingCustom ? '正在保存同步...' : '保存全部自定义并实时同步三端'}
          </button>
        </div>
      </section>

      {/* 区块 2：已上传媒体管理 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>2. 已上传媒体管理</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              查看本机离线媒体目录中的全部图片与音频资源，支持在线预览与一键清理冗余文件
            </p>
          </div>
          <button
            type="button"
            disabled={mediaLoading}
            onClick={() => void loadMediaList()}
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            {mediaLoading ? '刷新中...' : '刷新列表'}
          </button>
        </div>

        {mediaError && (
          <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 8 }}>{mediaError}</div>
        )}
        {mediaNotice && (
          <div style={{ fontSize: 12, color: 'var(--secondary)', marginBottom: 8 }}>{mediaNotice}</div>
        )}

        {mediaList.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', padding: '10px 0' }}>
            {mediaLoading ? '正在加载已上传媒体...' : '当前暂无已上传的本地媒体文件'}
          </div>
        ) : (
          <div style={{ maxHeight: 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {mediaList.map((item) => (
              <div
                key={item.filename}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  padding: '8px 10px',
                  borderRadius: 10,
                  background: 'rgba(20, 7, 11, 0.45)',
                  border: '1px solid rgba(74, 35, 45, 0.5)',
                  fontSize: 12,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, flex: 1 }}>
                  {item.category === 'image' ? (
                    <img
                      src={item.url}
                      alt={item.filename}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: 6,
                        objectFit: 'cover',
                        border: '1px solid rgba(243, 198, 182, 0.35)',
                        flexShrink: 0,
                      }}
                    />
                  ) : (
                    <span
                      className="pill-badge"
                      style={{ padding: '2px 8px', fontSize: 11, flexShrink: 0 }}
                    >
                      音频
                    </span>
                  )}
                  <div style={{ minWidth: 0 }}>
                    <div
                      className="mono"
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={item.filename}
                    >
                      {item.filename}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                      {item.category === 'image' ? '图片' : '音频'} ·{' '}
                      <span className="mono">{formatFileSize(item.sizeBytes)}</span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-ghost"
                    style={{ padding: '4px 10px', fontSize: 12, textDecoration: 'none' }}
                  >
                    预览
                  </a>
                  <button
                    type="button"
                    disabled={deletingMediaName !== null}
                    onClick={() => void handleDeleteMedia(item)}
                    className="btn btn-danger"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                  >
                    {deletingMediaName === item.filename ? '删除中...' : '删除'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 区块 3：三套盛典主题皮肤一键切换 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>3. 盛典主题皮肤包一键切换</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              点击切换后立即写入本机偏好，同机打开的大屏窗口无需刷新实时同步换肤
            </p>
          </div>
          <span className="pill-badge mono" style={{ fontSize: 11 }}>
            ACTIVE: {currentSkin.toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {THEME_OPTIONS.map((option) => {
            const selected = currentSkin === option.id
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectSkin(option.id)}
                className={selected ? 'velvet-rim-card' : 'velvet-surface'}
                style={{
                  textAlign: 'left',
                  padding: 14,
                  borderRadius: 12,
                  cursor: 'pointer',
                  color: 'var(--on-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  outline: selected ? '1px solid var(--primary)' : 'none',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {option.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 6,
                          background: hex,
                          border: '1px solid rgba(255, 255, 255, 0.24)',
                        }}
                      />
                    ))}
                  </div>
                  {selected && (
                    <span className="mono" style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 700 }}>
                      使用中
                    </span>
                  )}
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{option.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                    {option.subtitle}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* 区块 4：分轨舞台音效试听与音量控台 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>4. 分轨舞台音效试听与音量控台</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              优先播放上方已上传的自定义音轨，未配置时自动无缝回退纯离线 Web Audio 合成音效
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMasterMuted}
            className={`btn ${masterMuted ? 'btn-danger' : 'btn-success'}`}
            style={{ fontSize: 12 }}
          >
            {masterMuted ? '总控：已静音（点此取消）' : '总控：声音开启'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, marginBottom: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>礼花轨（开奖音效）</span>
              <strong className="mono">{Math.round(fanfareVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(fanfareVolume * 100)}
              onChange={(e) => setFanfareVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>提示轨（切场/开赛哨）</span>
              <strong className="mono">{Math.round(sfxVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(sfxVolume * 100)}
              onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>氛围轨（背景音乐 / 脉冲）</span>
              <strong className="mono">{Math.round(bgmVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(bgmVolume * 100)}
              onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-primary" onClick={playFanfare}>
            试听开奖礼花
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => playCueSfx('go')}>
            试听开赛哨音
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => playCueSfx('switch')}>
            试听切场提示
          </button>
          <button
            type="button"
            className={`btn ${ambientRunning ? 'btn-danger' : 'btn-secondary'}`}
            onClick={toggleAmbientPulse}
          >
            {ambientRunning ? '停止背景音乐 / 氛围' : '试听背景音乐 / 氛围'}
          </button>
        </div>
      </section>

      {/* 区块 5：内置 1,000 虚拟观众协程压测器 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>5. 内置 1,000 虚拟观众协程压测器</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              开场前 1 分钟一键模拟高并发局域网互动写入，校验吞吐量、P95 延迟与系统句柄上限
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {VIRTUAL_USER_OPTIONS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setVirtualUsers(count)}
                className={`btn mono ${virtualUsers === count ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '6px 12px', fontSize: 12 }}
                disabled={benchmarkLoading}
              >
                {count} 人
              </button>
            ))}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleRunBenchmark()}
              disabled={benchmarkLoading}
            >
              {benchmarkLoading ? '正在压测...' : '运行开场前 1 分钟压测'}
            </button>
          </div>
        </div>

        {benchmarkError && (
          <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 10 }}>{benchmarkError}</div>
        )}

        {benchmarkReport && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                className="pill-badge"
                style={{
                  borderColor: benchmarkReport.passed
                    ? 'rgba(74, 222, 128, 0.45)'
                    : 'rgba(244, 63, 94, 0.45)',
                  color: benchmarkReport.passed ? '#86efac' : '#fda4af',
                }}
              >
                {benchmarkReport.passed ? '压测通过 · 满足现场千人并发标准' : '压测告警 · 建议检查资源与网络'}
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                虚拟观众 {benchmarkReport.virtual_users} 人 · 消息总量 {benchmarkReport.total_messages} · 耗时{' '}
                {benchmarkReport.duration_ms.toFixed(1)} ms
              </span>
            </div>

            <div className="tnum" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>吞吐量</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.throughput_msg_per_sec.toFixed(0)} <span style={{ fontSize: 11 }}>msg/s</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>P95 延迟</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.p95_latency_ms.toFixed(2)} <span style={{ fontSize: 11 }}>ms</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>RSS 内存</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.rss_memory_mb.toFixed(1)} <span style={{ fontSize: 11 }}>MB</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>FD 句柄上限</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.fd_soft_limit}
                </div>
              </div>
            </div>

            {benchmarkReport.notes.length > 0 && (
              <ul
                style={{
                  listStyle: 'disc',
                  paddingLeft: 18,
                  fontSize: 12,
                  color: 'var(--on-surface-variant)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {benchmarkReport.notes.map((note, idx) => (
                  <li key={`${idx}-${note}`}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 区块 6：全景复盘 Excel 报表一键导出 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>6. 全景复盘 Excel 报表一键导出</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              导出本场活动完整名单、中奖核销明细与互动统计报表（<code className="mono">lan_raffle_report.xlsx</code>）
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleExportExcel()}
            disabled={exportLoading}
          >
            {exportLoading ? '正在生成 Excel...' : '导出复盘报表 (.xlsx)'}
          </button>
        </div>
        {exportMessage && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--primary)' }}>{exportMessage}</div>
        )}
      </section>

      {/* 区块 7：软件版本与自动更新 */}
      <section
        id="ops-app-updater-card"
        ref={updateSectionRef}
        className="velvet-rim-card"
        style={{ padding: 18, borderRadius: 14 }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: 15, fontWeight: 700 }}>7. 软件版本与自动更新</h3>
              <span
                className="pill-badge mono"
                style={{
                  fontSize: 11,
                  borderColor: updater.isDesktopApp
                    ? 'rgba(245, 208, 169, 0.45)'
                    : 'rgba(148, 163, 184, 0.4)',
                  color: updater.isDesktopApp ? 'var(--secondary)' : 'var(--on-surface-variant)',
                }}
              >
                {updater.isDesktopApp ? '桌面客户端' : '浏览器预览'}
              </span>
              <span className="pill-badge mono" style={{ fontSize: 11 }}>
                当前版本 v{updater.currentVersion}
              </span>
            </div>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 4 }}>
              支持联网一键检测 GitHub Releases 新版本与桌面端热更新；离线局域网现场可完全跳过，不影响演出运行
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={
                updater.status === 'checking' ||
                updater.status === 'downloading' ||
                updater.status === 'installing' ||
                updater.status === 'restarting'
              }
              onClick={() => void updater.checkForUpdate()}
              style={{ fontSize: 12 }}
            >
              {updater.status === 'checking' ? '正在检查更新...' : '检查更新'}
            </button>
            <a
              href={RELEASES_URL}
              target="_blank"
              rel="noreferrer"
              className="btn btn-secondary"
              style={{ fontSize: 12, textDecoration: 'none' }}
            >
              GitHub 发布页
            </a>
          </div>
        </div>

        {/* 状态概览条 */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 8,
            marginBottom: updater.updateInfo?.available || updater.status === 'error' ? 12 : 0,
            fontSize: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {updater.status === 'up_to_date' && (
              <span
                className="pill-badge"
                style={{
                  borderColor: 'rgba(74, 222, 128, 0.45)',
                  color: '#86efac',
                  fontSize: 11,
                }}
              >
                已是最新版本（v{updater.currentVersion}）
              </span>
            )}
            {updater.status === 'idle' && (
              <span style={{ color: 'var(--on-surface-variant)' }}>
                点击「检查更新」可实时查询最新正式版本
              </span>
            )}
            {updater.status === 'checking' && (
              <span style={{ color: 'var(--secondary)' }}>正在连接更新源校验版本清单...</span>
            )}
            {(updater.status === 'available' ||
              updater.status === 'downloading' ||
              updater.status === 'installing' ||
              updater.status === 'restarting') &&
              updater.updateInfo?.version && (
                <span
                  className="pill-badge"
                  style={{
                    borderColor: 'rgba(245, 208, 169, 0.55)',
                    background: 'rgba(245, 208, 169, 0.14)',
                    color: 'var(--secondary)',
                    fontSize: 11,
                  }}
                >
                  发现新版本 v{updater.updateInfo.version}
                </span>
              )}
          </div>
          {updater.lastCheckedAt && (
            <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
              上次检查：{updater.lastCheckedAt}
            </span>
          )}
        </div>

        {/* 发现新版本详情与升级操作区 */}
        {updater.updateInfo?.available && (
          <div
            className="velvet-surface"
            style={{
              padding: 14,
              borderRadius: 12,
              border: '1px solid rgba(245, 208, 169, 0.35)',
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              marginBottom: updater.status === 'error' ? 12 : 0,
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                <strong className="champagne-text mono" style={{ fontSize: 16 }}>
                  v{updater.updateInfo.version || '新版本'}
                </strong>
                <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                  发布日期：{formatReleaseDate(updater.updateInfo.pub_date)}
                </span>
              </div>

              {updater.isDesktopApp ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={
                    updater.status === 'downloading' ||
                    updater.status === 'installing' ||
                    updater.status === 'restarting'
                  }
                  onClick={() => void updater.installUpdate()}
                  style={{ fontSize: 12 }}
                >
                  {updater.status === 'downloading'
                    ? '正在下载安装包...'
                    : updater.status === 'installing'
                      ? '正在校验并安装...'
                      : updater.status === 'restarting'
                        ? '即将重启客户端...'
                        : '立即下载并重启更新'}
                </button>
              ) : (
                <a
                  href={LATEST_RELEASE_PAGE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-primary"
                  style={{ fontSize: 12, textDecoration: 'none' }}
                >
                  前往 GitHub Releases 下载安装包
                </a>
              )}
            </div>

            {!updater.isDesktopApp && (
              <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                当前运行在浏览器预览模式，无法直接执行桌面静默安装；请前往 GitHub Releases 下载对应系统安装包覆盖升级。
              </div>
            )}

            {/* 更新日志 */}
            <div>
              <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6, color: 'var(--on-surface)' }}>
                更新日志
              </div>
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: 'rgba(20, 7, 11, 0.55)',
                  border: '1px solid rgba(74, 35, 45, 0.55)',
                  fontSize: 12,
                  lineHeight: 1.6,
                  color: 'var(--on-surface-variant)',
                  whiteSpace: 'pre-wrap',
                  maxHeight: 200,
                  overflowY: 'auto',
                }}
              >
                {updater.updateInfo.notes?.trim() || '本次发布包含稳定性改进与体验优化，详见 GitHub Release 说明。'}
              </div>
            </div>

            {/* 桌面端实时下载与安装进度条 */}
            {updater.isDesktopApp &&
              (updater.status === 'downloading' ||
                updater.status === 'installing' ||
                updater.status === 'restarting' ||
                updater.progress) && (() => {
                const downloaded = updater.progress?.downloaded ?? 0
                const total = updater.progress?.total ?? null
                const percent =
                  updater.status === 'installing' || updater.status === 'restarting'
                    ? 100
                    : resolveProgressPercent(downloaded, total, updater.progress?.percent)
                const stageText =
                  updater.status === 'restarting'
                    ? '更新已安装完成，正在重启应用...'
                    : updater.status === 'installing'
                      ? '下载完成，正在验证签名并安装更新...'
                      : '正在下载更新包...'

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12,
                      }}
                    >
                      <span style={{ color: 'var(--secondary)', fontWeight: 600 }}>{stageText}</span>
                      <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                        {percent !== null ? `${percent}%` : '计算中...'}
                        {' · '}
                        {formatFileSize(downloaded)}
                        {typeof total === 'number' && total > 0 ? ` / ${formatFileSize(total)}` : ''}
                      </span>
                    </div>
                    <div
                      style={{
                        width: '100%',
                        height: 8,
                        borderRadius: 999,
                        background: 'rgba(255, 255, 255, 0.1)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          width: `${percent ?? 18}%`,
                          height: '100%',
                          borderRadius: 999,
                          background: 'linear-gradient(90deg, var(--primary), var(--secondary))',
                          transition: 'width 180ms ease-out',
                        }}
                      />
                    </div>
                  </div>
                )
              })()}
          </div>
        )}

        {/* 离线或检查失败提示 */}
        {updater.status === 'error' && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 10,
              background: 'rgba(127, 29, 29, 0.34)',
              border: '1px solid rgba(244, 63, 94, 0.45)',
              color: '#fda4af',
              fontSize: 12,
              lineHeight: 1.6,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ fontWeight: 700 }}>{updater.errorMessage || '检查更新失败，无法连接更新源'}</div>
            <div style={{ color: '#fecdd3' }}>
              提示：离线局域网环境下不影响现场抽奖与游戏正常使用。
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
