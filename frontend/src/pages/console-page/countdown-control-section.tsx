import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, RotateCcw, Sparkles, Timer } from 'lucide-react'
import { Badge, Button, Input, Label } from '@/components/ui'
import type {
  CountdownAction,
  CountdownMode,
  CountdownState,
  CountdownUpdatePayload,
} from '@/types/domain'
import {
  computeCountdownRemainingMs,
  computeNextMidnightMs,
  computeNextNewYearMs,
  computeNextTopOfHourMs,
  COUNTDOWN_COPY_PRESETS,
  COUNTDOWN_DURATION_PRESETS,
  formatCountdownDisplay,
  parseDatetimeLocalInputValue,
  toDatetimeLocalInputValue,
} from '@/utils/countdown'

interface CountdownControlSectionProps {
  countdown: CountdownState
  disabled?: boolean
  onUpdate: (
    patch: { countdown?: CountdownUpdatePayload; countdown_action?: CountdownAction },
    successMsg?: string,
  ) => Promise<void>
}

/**
 * 主控台右侧「大屏显示与遥控」内嵌的倒计时控场面板：
 * 支持自由时长 / 目标时刻双模式、跨年与整点快捷预设、标题与祝福语文案编辑及启停/烟花测试
 * @param props 当前倒计时状态、禁用态与更新回调
 * @returns 倒计时控场区组件
 */
export function CountdownControlSection({
  countdown,
  disabled = false,
  onUpdate,
}: CountdownControlSectionProps) {
  const clockOffsetRef = useRef<number>(
    countdown.server_now_ms > 0 ? countdown.server_now_ms - Date.now() : 0,
  )
  const countdownRef = useRef<CountdownState>(countdown)
  countdownRef.current = countdown

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    computeCountdownRemainingMs(countdown, Date.now(), clockOffsetRef.current),
  )

  const [titleInput, setTitleInput] = useState<string>(countdown.title)
  const [subtitleInput, setSubtitleInput] = useState<string>(countdown.subtitle)
  const [celebrationTitleInput, setCelebrationTitleInput] = useState<string>(
    countdown.celebration_title,
  )
  const [celebrationSubtitleInput, setCelebrationSubtitleInput] = useState<string>(
    countdown.celebration_subtitle,
  )
  const [customMinutes, setCustomMinutes] = useState<string>(
    String(Math.floor(countdown.duration_sec / 60)),
  )
  const [customSeconds, setCustomSeconds] = useState<string>(String(countdown.duration_sec % 60))
  const [targetInput, setTargetInput] = useState<string>(() =>
    toDatetimeLocalInputValue(countdown.target_timestamp_ms),
  )

  // 同步外部状态变更（含时钟偏移校准）
  useEffect(() => {
    if (countdown.server_now_ms > 0) {
      clockOffsetRef.current = countdown.server_now_ms - Date.now()
    }
    setRemainingMs(computeCountdownRemainingMs(countdown, Date.now(), clockOffsetRef.current))
    setTitleInput(countdown.title)
    setSubtitleInput(countdown.subtitle)
    setCelebrationTitleInput(countdown.celebration_title)
    setCelebrationSubtitleInput(countdown.celebration_subtitle)
    setCustomMinutes(String(Math.floor(countdown.duration_sec / 60)))
    setCustomSeconds(String(countdown.duration_sec % 60))
    setTargetInput(toDatetimeLocalInputValue(countdown.target_timestamp_ms))
  }, [countdown])

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingMs(
        computeCountdownRemainingMs(countdownRef.current, Date.now(), clockOffsetRef.current),
      )
    }, 200)
    return () => {
      window.clearInterval(timer)
    }
  }, [])

  const formatted = useMemo(() => formatCountdownDisplay(remainingMs), [remainingMs])

  const effectiveCelebrating =
    countdown.status === 'celebrating' ||
    (countdown.status === 'running' && remainingMs <= 0)

  const statusMeta = useMemo(() => {
    if (effectiveCelebrating) {
      return { label: '烟花庆祝中', tone: 'text-amber-300 border-amber-400/40 bg-amber-500/15' }
    }
    if (countdown.status === 'running') {
      return {
        label: '倒数进行中',
        tone: 'text-emerald-300 border-emerald-400/40 bg-emerald-500/15',
      }
    }
    if (countdown.status === 'paused') {
      return { label: '已暂停', tone: 'text-sky-300 border-sky-400/40 bg-sky-500/15' }
    }
    return { label: '待机就绪', tone: 'text-muted-foreground border-border/70 bg-transparent' }
  }, [countdown.status, effectiveCelebrating])

  const handleModeChange = (mode: CountdownMode) => {
    if (mode === countdown.mode) return
    const payload: CountdownUpdatePayload = { mode }
    if (mode === 'target_time' && !countdown.target_timestamp_ms) {
      payload.target_timestamp_ms = computeNextNewYearMs()
    }
    void onUpdate({ countdown: payload })
  }

  const handleApplyCustomDuration = () => {
    const mins = Math.max(0, Number.parseInt(customMinutes || '0', 10) || 0)
    const secs = Math.max(0, Number.parseInt(customSeconds || '0', 10) || 0)
    const total = Math.max(5, Math.min(86400, mins * 60 + secs))
    void onUpdate({ countdown: { mode: 'duration', duration_sec: total } }, '已更新倒计时时长')
  }

  const handleApplyTargetTimestamp = (ts: number, label: string) => {
    setTargetInput(toDatetimeLocalInputValue(ts))
    void onUpdate(
      { countdown: { mode: 'target_time', target_timestamp_ms: ts } },
      `目标时刻已设为${label}`,
    )
  }

  const handleApplyCopy = () => {
    void onUpdate(
      {
        countdown: {
          title: titleInput.trim() || '重要时刻倒计时',
          subtitle: subtitleInput.trim(),
          celebration_title: celebrationTitleInput.trim() || '新年快乐！',
          celebration_subtitle: celebrationSubtitleInput.trim(),
        },
      },
      '已同步倒计时与祝福文案',
    )
  }

  const handlePrimaryAction = () => {
    if (countdown.status === 'running' && !effectiveCelebrating) {
      if (countdown.mode === 'duration') {
        void onUpdate({ countdown_action: 'pause' })
      }
      return
    }
    if (countdown.status === 'paused') {
      void onUpdate({ countdown_action: 'resume' })
      return
    }
    if (countdown.mode === 'target_time') {
      const parsedTs = parseDatetimeLocalInputValue(targetInput) ?? countdown.target_timestamp_ms
      const nextTs = parsedTs ?? computeNextNewYearMs()
      void onUpdate({
        countdown: { mode: 'target_time', target_timestamp_ms: nextTs },
        countdown_action: 'start',
      })
      return
    }
    void onUpdate({ countdown_action: 'start' })
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-primary/25 bg-[var(--surface-low)]/85 p-2.5">
      {/* 实时状态与剩余时间 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-primary">
          <Timer className="h-3.5 w-3.5" />
          <span>倒计时控场</span>
        </div>
        <Badge variant="outline" className={`px-1.5 py-0 text-[10px] ${statusMeta.tone}`}>
          {statusMeta.label}
        </Badge>
      </div>

      <div className="flex items-baseline justify-between rounded-md border border-border/60 bg-background/40 px-2.5 py-1.5">
        <span className="text-[10px] text-muted-foreground">
          {countdown.mode === 'target_time' ? '距目标时刻' : '当前剩余'}
        </span>
        <span className="mono tnum champagne-text text-base font-extrabold tracking-wide">
          {formatted.days > 0 ? `${formatted.days}天 ` : ''}
          {formatted.text}
        </span>
      </div>

      {/* 双模式切换 */}
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          size="sm"
          variant={countdown.mode === 'duration' ? 'default' : 'secondary'}
          disabled={disabled}
          onClick={() => handleModeChange('duration')}
          className="h-7 text-[11px]"
        >
          自由时长
        </Button>
        <Button
          type="button"
          size="sm"
          variant={countdown.mode === 'target_time' ? 'default' : 'secondary'}
          disabled={disabled}
          onClick={() => handleModeChange('target_time')}
          className="h-7 text-[11px]"
        >
          目标时刻
        </Button>
      </div>

      {/* 时长 / 目标时刻配置 */}
      {countdown.mode === 'duration' ? (
        <div className="space-y-1.5">
          <div className="grid grid-cols-5 gap-1">
            {COUNTDOWN_DURATION_PRESETS.map((preset) => (
              <Button
                key={preset.seconds}
                type="button"
                size="sm"
                variant={countdown.duration_sec === preset.seconds ? 'default' : 'secondary'}
                disabled={disabled || countdown.status === 'running'}
                onClick={() =>
                  void onUpdate({ countdown: { mode: 'duration', duration_sec: preset.seconds } })
                }
                className="h-6 px-1 text-[10px]"
              >
                {preset.label}
              </Button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Input
              type="number"
              min={0}
              max={1440}
              value={customMinutes}
              disabled={disabled || countdown.status === 'running'}
              onChange={(e) => setCustomMinutes(e.target.value)}
              className="h-7 px-2 text-xs"
              aria-label="自定义分钟"
            />
            <span className="text-[11px] text-muted-foreground">分</span>
            <Input
              type="number"
              min={0}
              max={59}
              value={customSeconds}
              disabled={disabled || countdown.status === 'running'}
              onChange={(e) => setCustomSeconds(e.target.value)}
              className="h-7 px-2 text-xs"
              aria-label="自定义秒数"
            />
            <span className="text-[11px] text-muted-foreground">秒</span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled || countdown.status === 'running'}
              onClick={handleApplyCustomDuration}
              className="h-7 shrink-0 px-2 text-[11px]"
            >
              设定
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Input
            type="datetime-local"
            value={targetInput}
            disabled={disabled}
            onChange={(e) => {
              const val = e.target.value
              setTargetInput(val)
              const ts = parseDatetimeLocalInputValue(val)
              if (ts !== null) {
                void onUpdate({ countdown: { mode: 'target_time', target_timestamp_ms: ts } })
              }
            }}
            className="h-7 px-2 text-[11px]"
            aria-label="目标日期时间"
          />
          <div className="grid grid-cols-3 gap-1">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => handleApplyTargetTimestamp(computeNextNewYearMs(), '跨年 00:00')}
              className="h-6 px-1 text-[10px]"
            >
              跨年 00:00
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => handleApplyTargetTimestamp(computeNextMidnightMs(), '今晚 00:00')}
              className="h-6 px-1 text-[10px]"
            >
              今晚 00:00
            </Button>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={disabled}
              onClick={() => handleApplyTargetTimestamp(computeNextTopOfHourMs(), '下一整点')}
              className="h-6 px-1 text-[10px]"
            >
              下一整点
            </Button>
          </div>
        </div>
      )}

      {/* 情景模板与文案 */}
      <div className="space-y-1.5 pt-0.5">
        <div className="flex items-center justify-between">
          <Label className="text-[10px] text-muted-foreground">情景模板</Label>
          <div className="flex gap-1">
            {COUNTDOWN_COPY_PRESETS.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                disabled={disabled}
                onClick={() => {
                  setTitleInput(tpl.title)
                  setSubtitleInput(tpl.subtitle)
                  setCelebrationTitleInput(tpl.celebration_title)
                  setCelebrationSubtitleInput(tpl.celebration_subtitle)
                  void onUpdate(
                    {
                      countdown: {
                        title: tpl.title,
                        subtitle: tpl.subtitle,
                        celebration_title: tpl.celebration_title,
                        celebration_subtitle: tpl.celebration_subtitle,
                      },
                    },
                    `已套用「${tpl.label}」文案`,
                  )
                }}
                className="cursor-pointer rounded border border-border/70 px-1.5 py-0.5 text-[10px] text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        <Input
          value={titleInput}
          maxLength={40}
          disabled={disabled}
          onChange={(e) => setTitleInput(e.target.value)}
          placeholder="倒计时主标题（如：2027 跨年倒计时）"
          className="h-7 px-2 text-xs"
        />
        <Input
          value={celebrationTitleInput}
          maxLength={40}
          disabled={disabled}
          onChange={(e) => setCelebrationTitleInput(e.target.value)}
          placeholder="归零主祝福语（如：2027 新年快乐！）"
          className="h-7 px-2 text-xs"
        />
        <div className="flex gap-1.5">
          <Input
            value={celebrationSubtitleInput}
            maxLength={80}
            disabled={disabled}
            onChange={(e) => setCelebrationSubtitleInput(e.target.value)}
            placeholder="归零副祝福语（可选）"
            className="h-7 px-2 text-xs"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={disabled}
            onClick={handleApplyCopy}
            className="h-7 shrink-0 px-2 text-[11px]"
          >
            应用
          </Button>
        </div>
      </div>

      {/* 启停 / 重置 / 测试烟花 */}
      <div className="grid grid-cols-3 gap-1.5 pt-0.5">
        <Button
          type="button"
          size="sm"
          variant="default"
          disabled={
            disabled ||
            (countdown.mode === 'target_time' &&
              countdown.status === 'running' &&
              !effectiveCelebrating)
          }
          onClick={handlePrimaryAction}
          className="h-8 px-2 text-[11px]"
        >
          {countdown.status === 'running' && !effectiveCelebrating ? (
            countdown.mode === 'duration' ? (
              <>
                <Pause className="h-3.5 w-3.5" />
                暂停
              </>
            ) : (
              <>
                <Timer className="h-3.5 w-3.5" />
                倒数中
              </>
            )
          ) : countdown.status === 'paused' ? (
            <>
              <Play className="h-3.5 w-3.5" />
              继续
            </>
          ) : (
            <>
              <Play className="h-3.5 w-3.5" />
              开始
            </>
          )}
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={() => void onUpdate({ countdown_action: 'reset' }, '倒计时已重置')}
          className="h-8 px-2 text-[11px]"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置
        </Button>

        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={disabled}
          onClick={() =>
            void onUpdate({ countdown_action: 'celebrate' }, '已触发大屏烟花与祝福庆祝')
          }
          className="h-8 px-2 text-[11px]"
        >
          <Sparkles className="h-3.5 w-3.5" />
          烟花
        </Button>
      </div>
    </div>
  )
}
