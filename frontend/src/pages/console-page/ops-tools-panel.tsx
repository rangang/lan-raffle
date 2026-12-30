import { type RefObject, useCallback, useEffect, useRef, useState } from 'react'
import { Gauge, Music, Palette } from 'lucide-react'
import { toast } from 'sonner'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui'
import type { AppUpdaterState } from '@/hooks/use-app-updater'
import { useStageAudio } from '@/hooks/use-stage-audio'
import { requestJson } from '@/services/api-client'
import type { CustomBrandingConfig } from '@/types/domain'
import {
  applyThemeSkin,
  loadSavedThemeSkin,
  subscribeThemeSkinSync,
  type ThemeSkin,
} from '@/utils/theme-skin'
import { BrandingStudioSection } from './ops/branding-studio-section'
import { DEFAULT_CUSTOM_CONFIG, type MediaListItem } from './ops/ops-helpers'
import { SystemOpsSection } from './ops/system-ops-section'
import { ThemeAudioSection } from './ops/theme-audio-section'

export type OpsSubTab = 'brand' | 'audio' | 'system'

interface RawMediaListItem {
  filename: string
  category?: string
  media_type?: string
  type?: string
  size_bytes?: number
  size?: number
  url?: string
}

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
  activeSubTab?: OpsSubTab
  onSubTabChange?: (tab: OpsSubTab) => void
  updater: AppUpdaterState
  updateSectionRef?: RefObject<HTMLElement | null>
  onRefresh: () => Promise<void>
}

/**
 * 导播台「主题·压测与复盘」运维与全维度自定义工作台（3 个清爽子页签：品牌与视觉 / 音效与媒体库 / 压测·导出与更新）
 * @param props 当前场次自定义配置、更新器状态与刷新回调
 * @returns 运维与自定义工作台面板
 */
export function OpsToolsPanel({
  customConfig,
  isActive = true,
  activeSubTab,
  onSubTabChange,
  updater,
  updateSectionRef,
  onRefresh,
}: OpsToolsPanelProps) {
  const [internalSubTab, setInternalSubTab] = useState<OpsSubTab>('brand')
  const currentSubTab = activeSubTab ?? internalSubTab
  const handleSubTabChange = (next: string) => {
    const typed = next as OpsSubTab
    setInternalSubTab(typed)
    onSubTabChange?.(typed)
  }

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
  const [savingCustom, setSavingCustom] = useState<boolean>(false)
  const syncedConfigKeyRef = useRef<string>('')

  const [mediaList, setMediaList] = useState<MediaListItem[]>([])
  const [mediaLoading, setMediaLoading] = useState<boolean>(false)

  // NOTE: 实时将三轨自定义音频 URL 透传至 useStageAudio，导播上传后无需保存即可直接试听
  const stageAudio = useStageAudio(false, {
    bgmUrl: bgmAudioUrl,
    fanfareUrl: fanfareAudioUrl,
    sfxUrl: sfxAudioUrl,
  })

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
      toast.error(err instanceof Error ? err.message : '拉取已上传媒体列表失败')
    } finally {
      setMediaLoading(false)
    }
  }, [])

  useEffect(() => {
    if (isActive) {
      void loadMediaList()
    }
  }, [isActive, loadMediaList])

  useEffect(() => {
    return subscribeThemeSkinSync((skin) => {
      setCurrentSkin(skin)
    })
  }, [])

  const handleSelectSkin = (skin: ThemeSkin) => {
    setCurrentSkin(skin)
    applyThemeSkin(skin)
  }

  const handleSaveCustomConfig = async () => {
    if (savingCustom) return
    setSavingCustom(true)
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
        subtitle: subtitle.trim(),
        logo_url: logoUrl || null,
        stage_bg_url: stageBgUrl || null,
        stage_bg_opacity: Math.max(0, Math.min(0.95, Number(stageBgOpacity) || 0)),
        custom_primary_color: customPrimaryColor || null,
        mobile_welcome_text: mobileWelcomeText.trim(),
        qr_guide_text: qrGuideText.trim(),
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
      toast.success('已保存全部自定义配置，大屏与手机端已实时同步')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存自定义配置失败')
    } finally {
      setSavingCustom(false)
    }
  }

  const handleResetCustomDefaults = async () => {
    if (savingCustom) return
    setSavingCustom(true)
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
      toast.success('已恢复出厂默认视觉与音效配置，并实时同步三端')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '恢复出厂默认失败')
    } finally {
      setSavingCustom(false)
    }
  }

  const studioProps = {
    subtitle,
    setSubtitle,
    logoUrl,
    setLogoUrl,
    stageBgUrl,
    setStageBgUrl,
    stageBgOpacity,
    setStageBgOpacity,
    customPrimaryColor,
    setCustomPrimaryColor,
    mobileWelcomeText,
    setMobileWelcomeText,
    qrGuideText,
    setQrGuideText,
    bgmAudioUrl,
    setBgmAudioUrl,
    fanfareAudioUrl,
    setFanfareAudioUrl,
    sfxAudioUrl,
    setSfxAudioUrl,
    blockedWordsInput,
    setBlockedWordsInput,
    mediaList,
    mediaLoading,
    onReloadMedia: loadMediaList,
    onSaveCustomConfig: handleSaveCustomConfig,
    onResetCustomDefaults: handleResetCustomDefaults,
    savingCustom,
  }

  const themeAudioProps = {
    currentSkin,
    onSelectSkin: handleSelectSkin,
    masterMuted: stageAudio.masterMuted,
    bgmVolume: stageAudio.bgmVolume,
    fanfareVolume: stageAudio.fanfareVolume,
    sfxVolume: stageAudio.sfxVolume,
    ambientRunning: stageAudio.ambientRunning,
    toggleMasterMuted: stageAudio.toggleMasterMuted,
    setBgmVolume: stageAudio.setBgmVolume,
    setFanfareVolume: stageAudio.setFanfareVolume,
    setSfxVolume: stageAudio.setSfxVolume,
    playFanfare: stageAudio.playFanfare,
    playCueSfx: stageAudio.playCueSfx,
    toggleAmbientPulse: stageAudio.toggleAmbientPulse,
  }

  return (
    <Tabs value={currentSubTab} onValueChange={handleSubTabChange}>
      <TabsList className="w-fit">
        <TabsTrigger value="brand">
          <Palette className="h-3.5 w-3.5" />
          品牌与视觉皮肤
        </TabsTrigger>
        <TabsTrigger value="audio">
          <Music className="h-3.5 w-3.5" />
          音效试听与媒体库
        </TabsTrigger>
        <TabsTrigger value="system">
          <Gauge className="h-3.5 w-3.5" />
          压测·导出与更新
          {updater.updateInfo?.available && (
            <span className="ml-1 h-2 w-2 rounded-full bg-rose-500" />
          )}
        </TabsTrigger>
      </TabsList>

      <TabsContent value="brand" className="space-y-4">
        <ThemeAudioSection {...themeAudioProps} section="theme" />
        <BrandingStudioSection {...studioProps} section="studio" />
      </TabsContent>

      <TabsContent value="audio" className="space-y-4">
        <ThemeAudioSection {...themeAudioProps} section="audio" />
        <BrandingStudioSection {...studioProps} section="media" />
      </TabsContent>

      <TabsContent value="system">
        <SystemOpsSection updater={updater} updateSectionRef={updateSectionRef} />
      </TabsContent>
    </Tabs>
  )
}
