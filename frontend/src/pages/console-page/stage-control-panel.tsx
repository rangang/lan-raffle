import { useState } from 'react'
import { EyeOff, Music, Radio, Volume2, VolumeX } from 'lucide-react'
import { toast } from 'sonner'
import { Badge, Button, Card, Label, Separator, Switch } from '@/components/ui'
import { requestJson } from '@/services/api-client'
import type {
  StageControlState,
  StageControlUpdatePayload,
  StageVisualMode,
} from '@/types/domain'
import { DEFAULT_COUNTDOWN_STATE } from '@/utils/countdown'
import { CountdownControlSection } from './countdown-control-section'

interface StageControlPanelProps {
  stageControl: StageControlState
  allowJoin: boolean
  onControlUpdated: (nextControl: StageControlState) => void
  onError?: (message: string) => void
}

const VISUAL_MODE_OPTIONS: Array<{ value: StageVisualMode; label: string }> = [
  { value: 'auto', label: '跟随奖项' },
  { value: 'sphere_3d', label: '3D 星河' },
  { value: 'helix_3d', label: '3D 双螺旋' },
  { value: 'grid_3d', label: '3D 量子矩阵' },
  { value: 'slot_machine', label: '霓虹老虎机' },
  { value: 'marquee_grid', label: '炫光跑马灯' },
  { value: 'lucky_wheel', label: '幸运大转盘' },
  { value: 'countdown', label: '时刻倒计时' },
]

/**
 * 主控台右侧常驻「大屏显示与遥控」配置面板：
 * 集中控制大屏视觉模式、二维码/奖项/人数显隐、大屏音频开关以及远程收起中奖特写
 * @param props 当前大屏遥控状态、是否允许入池与状态更新回调
 * @returns 大屏遥控面板组件
 */
export function StageControlPanel({
  stageControl,
  allowJoin,
  onControlUpdated,
  onError,
}: StageControlPanelProps) {
  const [updating, setUpdating] = useState<boolean>(false)

  const sendControlUpdate = async (patch: StageControlUpdatePayload, successMsg?: string) => {
    if (updating) return
    setUpdating(true)
    onError?.('')
    try {
      const updated = await requestJson<StageControlState>('/api/v1/admin/stage/control', {
        method: 'PUT',
        body: JSON.stringify(patch),
      })
      onControlUpdated(updated)
      if (successMsg) {
        toast.success(successMsg)
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : '同步大屏控制指令失败'
      onError?.(message)
      toast.error(message)
    } finally {
      setUpdating(false)
    }
  }

  return (
    <Card variant="glass" className="flex flex-col gap-3 rounded-xl p-3.5">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
          <Radio className="h-3.5 w-3.5" />
          <span>大屏显示与遥控</span>
        </div>
        <Badge variant="outline" className="px-2 py-0 text-[10px] text-muted-foreground">
          实时同步
        </Badge>
      </div>

      {/* 舞台视觉模式 */}
      <div className="space-y-1.5">
        <Label className="text-[11px]">舞台视觉模式</Label>
        <div className="grid grid-cols-3 gap-1.5">
          {VISUAL_MODE_OPTIONS.map((option) => {
            const active = stageControl.visual_mode === option.value
            return (
              <Button
                key={option.value}
                type="button"
                size="sm"
                variant={active ? 'default' : 'secondary'}
                disabled={updating}
                onClick={() => void sendControlUpdate({ visual_mode: option.value })}
                className="h-7 px-2 text-[11px]"
              >
                {option.label}
              </Button>
            )
          })}
        </div>
      </div>

      {stageControl.visual_mode === 'countdown' && (
        <CountdownControlSection
          countdown={stageControl.countdown ?? DEFAULT_COUNTDOWN_STATE}
          disabled={updating}
          onUpdate={sendControlUpdate}
        />
      )}

      <Separator />

      {/* 大屏元素显隐 */}
      <div className="space-y-2">
        <Label className="text-[11px]">大屏展示元素</Label>
        <div className="grid grid-cols-2 gap-2">
          <div
            title={allowJoin ? '切换大屏扫码二维码显隐' : '当前场次已关闭扫码入池'}
            className="flex items-center justify-between rounded-lg border border-border/70 bg-[var(--surface-low)]/75 px-2.5 py-1.5"
          >
            <span className="text-[11px] text-foreground">二维码</span>
            <Switch
              disabled={updating || !allowJoin}
              checked={allowJoin && stageControl.show_qr}
              onCheckedChange={(checked) => void sendControlUpdate({ show_qr: checked })}
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-[var(--surface-low)]/75 px-2.5 py-1.5">
            <span className="text-[11px] text-foreground">奖项条</span>
            <Switch
              disabled={updating}
              checked={stageControl.show_prize_badge}
              onCheckedChange={(checked) => void sendControlUpdate({ show_prize_badge: checked })}
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-[var(--surface-low)]/75 px-2.5 py-1.5">
            <span className="text-[11px] text-foreground">在线人数</span>
            <Switch
              disabled={updating}
              checked={stageControl.show_participant_count}
              onCheckedChange={(checked) =>
                void sendControlUpdate({ show_participant_count: checked })
              }
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border/70 bg-[var(--surface-low)]/75 px-2.5 py-1.5">
            <span className="text-[11px] text-foreground">开奖按钮</span>
            <Switch
              disabled={updating}
              checked={stageControl.show_draw_button}
              onCheckedChange={(checked) => void sendControlUpdate({ show_draw_button: checked })}
            />
          </div>
        </div>
      </div>

      <Separator />

      {/* 大屏音频遥控 */}
      <div className="space-y-1.5">
        <Label className="text-[11px]">大屏音频控制</Label>
        <div className="grid grid-cols-2 gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={stageControl.bgm_playing ? 'default' : 'secondary'}
            disabled={updating}
            onClick={() => void sendControlUpdate({ bgm_playing: !stageControl.bgm_playing })}
            className="h-8 px-2 text-[11px]"
          >
            <Music className="h-3.5 w-3.5" />
            {stageControl.bgm_playing ? '音乐播放中' : '开启音乐'}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={stageControl.master_muted ? 'secondary' : 'default'}
            disabled={updating}
            onClick={() => void sendControlUpdate({ master_muted: !stageControl.master_muted })}
            className="h-8 px-2 text-[11px]"
          >
            {stageControl.master_muted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                音效已静音
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                音效已开启
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 中奖画面控场 */}
      <Button
        type="button"
        size="sm"
        variant="secondary"
        disabled={updating}
        onClick={() => void sendControlUpdate({ dismiss_spotlight: true }, '已通知大屏收起中奖特写')}
        className="w-full"
      >
        <EyeOff className="h-3.5 w-3.5" />
        收起大屏中奖特写
      </Button>
    </Card>
  )
}
