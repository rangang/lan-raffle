import type { CountdownState } from '../types/domain'

export const DEFAULT_COUNTDOWN_STATE: CountdownState = {
  mode: 'duration',
  status: 'idle',
  title: '重要时刻倒计时',
  subtitle: '全场聚焦 · 共同倒数',
  celebration_title: '新年快乐！',
  celebration_subtitle: '万事胜意 · 璀璨启程',
  duration_sec: 60,
  remaining_ms: 60000,
  target_timestamp_ms: null,
  end_at_ms: null,
  server_now_ms: 0,
}

export interface CountdownDurationPreset {
  label: string
  seconds: number
}

export const COUNTDOWN_DURATION_PRESETS: readonly CountdownDurationPreset[] = [
  { label: '10秒', seconds: 10 },
  { label: '1分', seconds: 60 },
  { label: '3分', seconds: 180 },
  { label: '5分', seconds: 300 },
  { label: '10分', seconds: 600 },
]

export interface CountdownCopyPreset {
  label: string
  title: string
  subtitle: string
  celebration_title: string
  celebration_subtitle: string
}

export const COUNTDOWN_COPY_PRESETS: readonly CountdownCopyPreset[] = [
  {
    label: '跨年盛典',
    title: '跨年倒计时',
    subtitle: '告别旧岁 · 迎接璀璨新年',
    celebration_title: '新年快乐！',
    celebration_subtitle: '万事胜意 · 岁岁平安',
  },
  {
    label: '活动开场',
    title: '盛典即将启幕',
    subtitle: '请各位嘉宾入座 · 精彩马上呈现',
    celebration_title: '盛典正式开启！',
    celebration_subtitle: '星河共赴 · 闪耀今夜',
  },
  {
    label: '中场休息',
    title: '中场茶歇倒计时',
    subtitle: '稍作休整 · 下半场惊喜不断',
    celebration_title: '精彩继续！',
    celebration_subtitle: '请各位嘉宾回到座位',
  },
]

export interface FormattedCountdown {
  days: number
  hours: number
  minutes: number
  seconds: number
  totalSeconds: number
  text: string
}

/**
 * 结合服务端时钟偏移量计算当前倒计时剩余毫秒数
 * @param countdown 服务端同步的倒计时状态
 * @param localNowMs 客户端当前本地毫秒时间戳
 * @param clockOffsetMs 服务端相对客户端的时钟偏移（server_now_ms - local_received_ms）
 * @returns 钳位在 >= 0 的剩余毫秒数
 */
export function computeCountdownRemainingMs(
  countdown: CountdownState,
  localNowMs: number,
  clockOffsetMs: number,
): number {
  if (countdown.status === 'celebrating') {
    return 0
  }
  if (countdown.status === 'running' && typeof countdown.end_at_ms === 'number') {
    const syncedNowMs = localNowMs + clockOffsetMs
    return Math.max(0, countdown.end_at_ms - syncedNowMs)
  }
  if (countdown.status === 'paused') {
    return Math.max(0, countdown.remaining_ms)
  }
  // idle 态：目标时刻模式若已配置目标时间则实时预览距目标剩余时间，否则展示预设时长
  if (countdown.mode === 'target_time' && typeof countdown.target_timestamp_ms === 'number') {
    const syncedNowMs = localNowMs + clockOffsetMs
    return Math.max(0, countdown.target_timestamp_ms - syncedNowMs)
  }
  return Math.max(0, countdown.duration_sec * 1000)
}

function padTwo(value: number): string {
  return String(value).padStart(2, '0')
}

/**
 * 将剩余毫秒数格式化为展示结构（向上取整到秒，避免最后 1 秒过早归零）
 * @param remainingMs 剩余毫秒数
 * @returns 天/时/分/秒与主显示字符串
 */
export function formatCountdownDisplay(remainingMs: number): FormattedCountdown {
  const clampedMs = Math.max(0, remainingMs)
  const totalSeconds = Math.ceil(clampedMs / 1000)
  const days = Math.floor(totalSeconds / 86400)
  const hours = Math.floor((totalSeconds % 86400) / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60

  const text =
    days > 0 || hours > 0
      ? `${padTwo(hours)}:${padTwo(minutes)}:${padTwo(seconds)}`
      : `${padTwo(minutes)}:${padTwo(seconds)}`

  return {
    days,
    hours,
    minutes,
    seconds,
    totalSeconds,
    text,
  }
}

/**
 * 计算今晚 00:00（次日零点）的本地时间戳
 * @param baseDate 基准时间
 * @returns 毫秒时间戳
 */
export function computeNextMidnightMs(baseDate: Date = new Date()): number {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate() + 1,
    0,
    0,
    0,
    0,
  )
  return next.getTime()
}

/**
 * 计算下一个公历新年（次年 1 月 1 日 00:00:00）的本地时间戳
 * @param baseDate 基准时间
 * @returns 毫秒时间戳
 */
export function computeNextNewYearMs(baseDate: Date = new Date()): number {
  const next = new Date(baseDate.getFullYear() + 1, 0, 1, 0, 0, 0, 0)
  return next.getTime()
}

/**
 * 计算下一个整点的本地时间戳
 * @param baseDate 基准时间
 * @returns 毫秒时间戳
 */
export function computeNextTopOfHourMs(baseDate: Date = new Date()): number {
  const next = new Date(
    baseDate.getFullYear(),
    baseDate.getMonth(),
    baseDate.getDate(),
    baseDate.getHours() + 1,
    0,
    0,
    0,
  )
  return next.getTime()
}

/**
 * 将毫秒时间戳转换为 HTML datetime-local 输入框格式（YYYY-MM-DDTHH:mm）
 * @param timestampMs 毫秒时间戳
 * @returns 格式化字符串
 */
export function toDatetimeLocalInputValue(timestampMs?: number | null): string {
  if (typeof timestampMs !== 'number' || Number.isNaN(timestampMs)) {
    return ''
  }
  const d = new Date(timestampMs)
  if (Number.isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}T${padTwo(d.getHours())}:${padTwo(d.getMinutes())}`
}

/**
 * 解析 HTML datetime-local 输入框字符串为毫秒时间戳
 * @param value 输入值
 * @returns 有效时间戳或 null
 */
export function parseDatetimeLocalInputValue(value: string): number | null {
  if (!value.trim()) return null
  const parsed = new Date(value).getTime()
  return Number.isNaN(parsed) ? null : parsed
}
