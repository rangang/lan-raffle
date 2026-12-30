import { type ChangeEvent, useRef, useState } from 'react'
import {
  ExternalLink,
  FolderOpen,
  ImagePlus,
  Music,
  Palette,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Slider,
} from '@/components/ui'
import { requestJson, uploadMediaAsset } from '@/services/api-client'
import { formatFileSize, type MediaListItem } from './ops-helpers'

type UploadSlotKey = 'logo' | 'stageBg' | 'bgm' | 'fanfare' | 'sfx'

function extractMediaFileName(url?: string | null): string {
  if (!url) return ''
  const parts = url.split('/')
  return parts[parts.length - 1] || url
}

interface BrandingStudioSectionProps {
  subtitle: string
  setSubtitle: (v: string) => void
  logoUrl: string | null
  setLogoUrl: (v: string | null) => void
  stageBgUrl: string | null
  setStageBgUrl: (v: string | null) => void
  stageBgOpacity: number
  setStageBgOpacity: (v: number) => void
  customPrimaryColor: string | null
  setCustomPrimaryColor: (v: string | null) => void
  mobileWelcomeText: string
  setMobileWelcomeText: (v: string) => void
  qrGuideText: string
  setQrGuideText: (v: string) => void
  bgmAudioUrl: string | null
  setBgmAudioUrl: (v: string | null) => void
  fanfareAudioUrl: string | null
  setFanfareAudioUrl: (v: string | null) => void
  sfxAudioUrl: string | null
  setSfxAudioUrl: (v: string | null) => void
  blockedWordsInput: string
  setBlockedWordsInput: (v: string) => void
  mediaList: MediaListItem[]
  mediaLoading: boolean
  onReloadMedia: () => Promise<void>
  onSaveCustomConfig: () => Promise<void>
  onResetCustomDefaults: () => Promise<void>
  savingCustom: boolean
  /** 仅渲染品牌自定义工作室、仅渲染媒体管理或全部渲染 */
  section?: 'all' | 'studio' | 'media'
}

/**
 * 品牌视觉、图片、三轨音效、敏感词库全维度自定义中心 + 已上传媒体管理
 */
export function BrandingStudioSection({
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
  onReloadMedia,
  onSaveCustomConfig,
  onResetCustomDefaults,
  savingCustom,
  section = 'all',
}: BrandingStudioSectionProps) {
  const [uploadingSlot, setUploadingSlot] = useState<UploadSlotKey | null>(null)
  const [resetDialogOpen, setResetDialogOpen] = useState<boolean>(false)
  const [pendingDeleteMedia, setPendingDeleteMedia] = useState<MediaListItem | null>(null)
  const [deletingMediaName, setDeletingMediaName] = useState<string | null>(null)

  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const stageBgInputRef = useRef<HTMLInputElement | null>(null)
  const bgmInputRef = useRef<HTMLInputElement | null>(null)
  const fanfareInputRef = useRef<HTMLInputElement | null>(null)
  const sfxInputRef = useRef<HTMLInputElement | null>(null)

  const handleMediaUpload = async (
    slot: UploadSlotKey,
    category: 'image' | 'audio',
    event: ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingSlot(slot)
    try {
      const uploaded = await uploadMediaAsset(file, category)
      if (slot === 'logo') setLogoUrl(uploaded.url)
      else if (slot === 'stageBg') setStageBgUrl(uploaded.url)
      else if (slot === 'bgm') setBgmAudioUrl(uploaded.url)
      else if (slot === 'fanfare') setFanfareAudioUrl(uploaded.url)
      else if (slot === 'sfx') setSfxAudioUrl(uploaded.url)
      toast.success(`已上传 ${uploaded.filename}，保存后立即同步三端`)
      void onReloadMedia()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '上传自定义媒体资源失败')
    } finally {
      setUploadingSlot(null)
    }
  }

  const handleConfirmDeleteMedia = async () => {
    if (!pendingDeleteMedia || deletingMediaName !== null) return
    const item = pendingDeleteMedia
    setDeletingMediaName(item.filename)
    try {
      await requestJson(`/api/v1/admin/media/${encodeURIComponent(item.filename)}`, {
        method: 'DELETE',
      })
      toast.success(`已删除媒体文件：${item.filename}`)
      setPendingDeleteMedia(null)
      await onReloadMedia()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除媒体文件失败')
    } finally {
      setDeletingMediaName(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 区块 1：品牌视觉、图片、音乐与规则全维度自定义中心 */}
      {(section === 'all' || section === 'studio') && (
      <Card variant="velvet">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <CardTitle className="champagne-text flex items-center gap-2 text-base font-extrabold">
            <Sparkles className="h-4 w-4 text-primary" />
            品牌视觉与音效自定义
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* 1.1 品牌图片上传 */}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* 品牌 Logo */}
            <div className="rounded-xl border border-border/70 bg-[var(--surface-low)]/65 p-3.5">
              <div className="mb-2.5 text-[13px] font-bold">品牌徽标（大屏与手机端）</div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleMediaUpload('logo', 'image', e)}
                className="hidden"
              />
              <div className="flex items-center gap-3">
                {logoUrl ? (
                  <img
                    src={logoUrl}
                    alt="品牌徽标预览"
                    className="h-12 w-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface)]/80 object-contain p-1"
                  />
                ) : (
                  <div className="grid h-12 w-12 place-items-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface)]/55 text-[11px] text-muted-foreground">
                    未设置
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={uploadingSlot !== null}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {uploadingSlot === 'logo'
                      ? '上传中...'
                      : logoUrl
                        ? '更换徽标'
                        : '上传徽标'}
                  </Button>
                  {logoUrl && (
                    <Button type="button" size="sm" variant="ghost" onClick={() => setLogoUrl(null)}>
                      清除
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* 大屏背景图 + 暗幕透明度 */}
            <div className="rounded-xl border border-border/70 bg-[var(--surface-low)]/65 p-3.5">
              <div className="mb-2.5 text-[13px] font-bold">大屏自定义背景图 &amp; 暗幕遮罩</div>
              <input
                ref={stageBgInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleMediaUpload('stageBg', 'image', e)}
                className="hidden"
              />
              <div className="mb-3 flex items-center gap-3">
                {stageBgUrl ? (
                  <img
                    src={stageBgUrl}
                    alt="大屏背景图预览"
                    className="h-10 w-16 rounded-lg border border-[var(--border-subtle)] object-cover"
                  />
                ) : (
                  <div className="grid h-10 w-16 place-items-center rounded-lg border border-dashed border-[var(--border-subtle)] bg-[var(--surface)]/55 text-[11px] text-muted-foreground">
                    默认底纹
                  </div>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={uploadingSlot !== null}
                    onClick={() => stageBgInputRef.current?.click()}
                  >
                    <ImagePlus className="h-3.5 w-3.5" />
                    {uploadingSlot === 'stageBg'
                      ? '上传中...'
                      : stageBgUrl
                        ? '更换背景图'
                        : '上传大屏背景图'}
                  </Button>
                  {stageBgUrl && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setStageBgUrl(null)}
                    >
                      清除背景图
                    </Button>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>背景暗幕透明度</span>
                  <strong className="mono text-foreground">{Math.round(stageBgOpacity * 100)}%</strong>
                </div>
                <Slider
                  min={0}
                  max={95}
                  step={1}
                  value={[Math.round(stageBgOpacity * 100)]}
                  onValueChange={([v]) => setStageBgOpacity((v ?? 45) / 100)}
                />
              </div>
            </div>
          </div>

          {/* 1.2 自定义文案与品牌主色 */}
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-border/70 bg-[var(--surface-low)]/65 p-3.5 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="studio-subtitle">大屏副标题</Label>
              <Input
                id="studio-subtitle"
                value={subtitle}
                maxLength={120}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="例如：2026 年度品牌盛典 · 荣耀之夜"
              />
            </div>

            <div className="space-y-1.5">
              <Label>品牌主色覆写（留空沿用当前主题色）</Label>
              <div className="flex items-center gap-2.5">
                <input
                  type="color"
                  value={customPrimaryColor || '#F3C6B6'}
                  onChange={(e) => setCustomPrimaryColor(e.target.value.toUpperCase())}
                  className="h-9 w-11 cursor-pointer rounded-lg border border-border bg-transparent p-0.5"
                />
                <span className="mono flex items-center gap-1.5 text-xs text-foreground">
                  <Palette className="h-3.5 w-3.5 text-primary" />
                  {customPrimaryColor ? customPrimaryColor : '默认皮肤主色'}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={!customPrimaryColor}
                  onClick={() => setCustomPrimaryColor(null)}
                  className="ml-auto"
                >
                  恢复默认主题色
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="studio-mobile-welcome">手机端欢迎引导语</Label>
              <Input
                id="studio-mobile-welcome"
                value={mobileWelcomeText}
                maxLength={120}
                onChange={(e) => setMobileWelcomeText(e.target.value)}
                placeholder="手机入池页副标题引导文案"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="studio-qr-guide">大屏扫码卡片引导语</Label>
              <Input
                id="studio-qr-guide"
                value={qrGuideText}
                maxLength={120}
                onChange={(e) => setQrGuideText(e.target.value)}
                placeholder="大屏右下角扫码卡片底部提示"
              />
            </div>
          </div>

          {/* 1.3 自定义音乐与三轨音效上传 */}
          <div className="rounded-xl border border-border/70 bg-[var(--surface-low)]/65 p-3.5">
            <div className="mb-3 flex items-center gap-1.5 text-[13px] font-bold">
              <Music className="h-4 w-4 text-primary" />
              自定义背景音乐与音效
            </div>

            <input
              ref={bgmInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleMediaUpload('bgm', 'audio', e)}
              className="hidden"
            />
            <input
              ref={fanfareInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleMediaUpload('fanfare', 'audio', e)}
              className="hidden"
            />
            <input
              ref={sfxInputRef}
              type="file"
              accept="audio/*"
              onChange={(e) => void handleMediaUpload('sfx', 'audio', e)}
              className="hidden"
            />

            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
              {[
                {
                  slot: 'bgm' as const,
                  title: '背景音乐',
                  url: bgmAudioUrl,
                  fallback: '默认内置音效',
                  uploadLabel: '上传音乐',
                  inputRef: bgmInputRef,
                  onClear: () => setBgmAudioUrl(null),
                },
                {
                  slot: 'fanfare' as const,
                  title: '开奖礼花音效',
                  url: fanfareAudioUrl,
                  fallback: '默认内置音效',
                  uploadLabel: '上传礼花',
                  inputRef: fanfareInputRef,
                  onClear: () => setFanfareAudioUrl(null),
                },
                {
                  slot: 'sfx' as const,
                  title: '游戏提示音效',
                  url: sfxAudioUrl,
                  fallback: '默认内置音效',
                  uploadLabel: '上传提示音',
                  inputRef: sfxInputRef,
                  onClear: () => setSfxAudioUrl(null),
                },
              ].map((track) => (
                <div
                  key={track.slot}
                  className="flex flex-col gap-2 rounded-lg border border-border/60 bg-[var(--surface)]/55 p-3"
                >
                  <div className="text-xs font-bold">{track.title}</div>
                  <div
                    className={`mono truncate text-[11px] ${
                      track.url ? 'text-[var(--secondary)]' : 'text-muted-foreground'
                    }`}
                    title={track.url ? extractMediaFileName(track.url) : track.fallback}
                  >
                    {track.url ? extractMediaFileName(track.url) : track.fallback}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={uploadingSlot !== null}
                      onClick={() => track.inputRef.current?.click()}
                      className="h-7 px-2.5 text-[11px]"
                    >
                      <Upload className="h-3 w-3" />
                      {uploadingSlot === track.slot ? '上传中...' : track.uploadLabel}
                    </Button>
                    {track.url && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={track.onClear}
                        className="h-7 px-2 text-[11px]"
                      >
                        清除
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 1.4 自定义敏感词库 */}
          <div className="space-y-1.5 rounded-xl border border-border/70 bg-[var(--surface-low)]/65 p-3.5">
            <Label htmlFor="studio-blocked-words" className="flex items-center gap-1.5 text-[13px] font-bold text-foreground">
              <ShieldAlert className="h-4 w-4 text-primary" />
              自定义本场敏感词库（逗号分隔）
            </Label>
            <Input
              id="studio-blocked-words"
              value={blockedWordsInput}
              onChange={(e) => setBlockedWordsInput(e.target.value)}
              placeholder="逗号分隔，用于拦截昵称与弹幕"
            />
          </div>

          {/* 底部保存与恢复出厂操作条 */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
            <Button
              type="button"
              variant="secondary"
              disabled={savingCustom || uploadingSlot !== null}
              onClick={() => setResetDialogOpen(true)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复出厂默认视觉与音效
            </Button>
            <Button
              type="button"
              disabled={savingCustom || uploadingSlot !== null}
              onClick={() => void onSaveCustomConfig()}
            >
              <Save className="h-3.5 w-3.5" />
              {savingCustom ? '正在保存同步...' : '保存全部自定义并实时同步三端'}
            </Button>
          </div>
        </CardContent>
      </Card>
      )}

      {/* 区块 2：已上传媒体管理 */}
      {(section === 'all' || section === 'media') && (
      <Card variant="glass">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <FolderOpen className="h-4 w-4 text-primary" />
            已上传媒体管理
          </CardTitle>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={mediaLoading}
            onClick={() => void onReloadMedia()}
          >
            <RefreshCw className={`h-3.5 w-3.5 ${mediaLoading ? 'animate-spin' : ''}`} />
            {mediaLoading ? '刷新中...' : '刷新列表'}
          </Button>
        </CardHeader>

        <CardContent>
          {mediaList.length === 0 ? (
            <div className="py-4 text-center text-xs text-muted-foreground">
              {mediaLoading ? '正在加载已上传媒体...' : '当前暂无已上传的本地媒体文件'}
            </div>
          ) : (
            <div className="flex max-h-56 flex-col gap-1.5 overflow-y-auto pr-1">
              {mediaList.map((item) => (
                <div
                  key={item.filename}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-[var(--surface-low)]/60 px-3 py-2 text-xs"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    {item.category === 'image' ? (
                      <img
                        src={item.url}
                        alt={item.filename}
                        className="h-8 w-8 shrink-0 rounded-md border border-[var(--border-subtle)] object-cover"
                      />
                    ) : (
                      <Badge variant="secondary" className="shrink-0">
                        音频
                      </Badge>
                    )}
                    <div className="min-w-0">
                      <div className="mono truncate font-semibold text-foreground" title={item.filename}>
                        {item.filename}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {item.category === 'image' ? '图片' : '音频'} ·{' '}
                        <span className="mono">{formatFileSize(item.sizeBytes)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button type="button" size="sm" variant="ghost" asChild className="h-7 px-2 text-xs">
                      <a href={item.url} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3 w-3" />
                        预览
                      </a>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={deletingMediaName !== null}
                      onClick={() => setPendingDeleteMedia(item)}
                      className="h-7 px-2 text-xs"
                    >
                      <Trash2 className="h-3 w-3" />
                      {deletingMediaName === item.filename ? '删除中...' : '删除'}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      )}

      {/* 恢复出厂默认二次确认 */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认恢复出厂默认视觉与音效配置？</AlertDialogTitle>
            <AlertDialogDescription>
              将清空自定义徽标、背景图、主色、自定义音效与屏蔽词，并同步至各端。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={savingCustom}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={savingCustom}
              onClick={(e) => {
                e.preventDefault()
                setResetDialogOpen(false)
                void onResetCustomDefaults()
              }}
              variant="destructive"
            >
              确认恢复默认
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 删除媒体文件二次确认 */}
      <AlertDialog
        open={pendingDeleteMedia !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteMedia(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除媒体文件「{pendingDeleteMedia?.filename}」？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后文件将从本地离线媒体目录永久移除。若当前大屏或奖项正在引用此文件，请先替换后再删除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingMediaName !== null}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingMediaName !== null}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmDeleteMedia()
              }}
              variant="destructive"
            >
              {deletingMediaName !== null ? '删除中...' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
