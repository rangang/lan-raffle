import { useState } from 'react'
import { Check, Music, Palette, Play, Radio, Square, Volume2, VolumeX } from 'lucide-react'
import { toast } from 'sonner'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Slider,
} from '@/components/ui'
import { cn } from '@/lib/utils'
import { requestJson } from '@/services/api-client'
import type { ThemeSkin } from '@/utils/theme-skin'

interface ThemeSkinOption {
  id: ThemeSkin
  name: string
  subtitle: string
  swatches: [string, string, string]
}

const THEME_OPTIONS: ThemeSkinOption[] = [
  {
    id: 'crimson',
    name: '绛红丝绒 · 摩登晚宴',
    subtitle: '玫瑰香槟金与深红丝绒',
    swatches: ['#14070B', '#F3C6B6', '#F5D0A9'],
  },
  {
    id: 'aurora',
    name: '暗夜极光 · 赛博盛典',
    subtitle: '深空玄黑、极光冰青与电光紫',
    swatches: ['#060913', '#67E8F9', '#A78BFA'],
  },
  {
    id: 'liquid',
    name: '液态钛银 · 空间玻璃',
    subtitle: '深石墨底、液态银白与冰蓝光晕',
    swatches: ['#0E1117', '#E2E8F0', '#7DD3FC'],
  },
]

interface ThemeAudioSectionProps {
  currentSkin: ThemeSkin
  onSelectSkin: (skin: ThemeSkin) => void
  masterMuted: boolean
  bgmVolume: number
  fanfareVolume: number
  sfxVolume: number
  ambientRunning: boolean
  toggleMasterMuted: () => void
  setBgmVolume: (v: number) => void
  setFanfareVolume: (v: number) => void
  setSfxVolume: (v: number) => void
  playFanfare: () => void
  playCueSfx: (kind: 'go' | 'switch') => void
  toggleAmbientPulse: () => void
  /** 仅渲染皮肤切换、仅渲染音效控台或全部渲染 */
  section?: 'all' | 'theme' | 'audio'
}

/**
 * 盛典主题皮肤包一键切换 + 分轨舞台音效试听与音量控台
 */
export function ThemeAudioSection({
  currentSkin,
  onSelectSkin,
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
  section = 'all',
}: ThemeAudioSectionProps) {
  const [syncingStageAudio, setSyncingStageAudio] = useState<boolean>(false)

  const handleSyncVolumeToStage = async () => {
    if (syncingStageAudio) return
    setSyncingStageAudio(true)
    try {
      await requestJson('/api/v1/admin/stage/control', {
        method: 'PUT',
        body: JSON.stringify({
          bgm_volume: bgmVolume,
          fanfare_volume: fanfareVolume,
          sfx_volume: sfxVolume,
        }),
      })
      toast.success('已将当前三轨音量同步至大屏')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '同步音量至大屏失败')
    } finally {
      setSyncingStageAudio(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* 区块 3：三套盛典主题皮肤一键切换 */}
      {(section === 'all' || section === 'theme') && (
      <Card variant="glass">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <Palette className="h-4 w-4 text-primary" />
            主题皮肤
          </CardTitle>
        </CardHeader>

        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {THEME_OPTIONS.map((option) => {
              const selected = currentSkin === option.id
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    onSelectSkin(option.id)
                    toast.success(`已切换至「${option.name}」皮肤`)
                  }}
                  className={cn(
                    'flex cursor-pointer flex-col gap-2.5 rounded-xl p-3.5 text-left transition-all',
                    selected
                      ? 'velvet-rim-card ring-1 ring-primary'
                      : 'velvet-surface hover:border-[var(--border-subtle)]',
                  )}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex gap-1.5">
                      {option.swatches.map((hex) => (
                        <span
                          key={hex}
                          className="h-5 w-5 rounded-md border border-white/25"
                          style={{ background: hex }}
                        />
                      ))}
                    </div>
                    {selected && (
                      <Badge variant="default" className="gap-1 px-2 py-0 text-[10px]">
                        <Check className="h-3 w-3" />
                        使用中
                      </Badge>
                    )}
                  </div>
                  <div>
                    <div className="text-[13px] font-bold text-foreground">{option.name}</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">{option.subtitle}</div>
                  </div>
                </button>
              )
            })}
          </div>
        </CardContent>
      </Card>
      )}

      {/* 区块 4：分轨舞台音效试听与音量控台 */}
      {(section === 'all' || section === 'audio') && (
      <Card variant="glass">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <Music className="h-4 w-4 text-primary" />
            舞台音效试听与音量
          </CardTitle>
          <Button
            type="button"
            size="sm"
            variant={masterMuted ? 'destructive' : 'success'}
            onClick={toggleMasterMuted}
          >
            {masterMuted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                总控：已静音（点此取消）
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                总控：声音开启
              </>
            )}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-2 rounded-xl border border-border/60 bg-[var(--surface-low)]/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span>礼花轨（开奖音效）</span>
                <strong className="mono text-primary">{Math.round(fanfareVolume * 100)}%</strong>
              </div>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[Math.round(fanfareVolume * 100)]}
                onValueChange={([v]) => setFanfareVolume((v ?? 85) / 100)}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-border/60 bg-[var(--surface-low)]/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span>提示轨（切场/开赛哨）</span>
                <strong className="mono text-primary">{Math.round(sfxVolume * 100)}%</strong>
              </div>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[Math.round(sfxVolume * 100)]}
                onValueChange={([v]) => setSfxVolume((v ?? 75) / 100)}
              />
            </div>

            <div className="space-y-2 rounded-xl border border-border/60 bg-[var(--surface-low)]/60 p-3">
              <div className="flex items-center justify-between text-xs">
                <span>氛围轨（背景音乐 / 脉冲）</span>
                <strong className="mono text-primary">{Math.round(bgmVolume * 100)}%</strong>
              </div>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[Math.round(bgmVolume * 100)]}
                onValueChange={([v]) => setBgmVolume((v ?? 35) / 100)}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" onClick={playFanfare}>
              <Play className="h-3.5 w-3.5" />
              试听开奖礼花
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => playCueSfx('go')}>
              试听开赛哨音
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={() => playCueSfx('switch')}>
              试听切场提示
            </Button>
            <Button
              type="button"
              size="sm"
              variant={ambientRunning ? 'destructive' : 'secondary'}
              onClick={toggleAmbientPulse}
            >
              {ambientRunning ? (
                <>
                  <Square className="h-3.5 w-3.5" />
                  停止背景音乐 / 氛围
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  试听背景音乐 / 氛围
                </>
              )}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={syncingStageAudio}
              onClick={() => void handleSyncVolumeToStage()}
              className="ml-auto"
            >
              <Radio className="h-3.5 w-3.5" />
              {syncingStageAudio ? '同步中...' : '应用音量到大屏'}
            </Button>
          </div>
        </CardContent>
      </Card>
      )}
    </div>
  )
}
