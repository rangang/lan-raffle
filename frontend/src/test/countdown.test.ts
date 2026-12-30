import { describe, expect, it } from 'vitest'
import type { CountdownState } from '../types/domain'
import {
  computeCountdownRemainingMs,
  computeNextMidnightMs,
  computeNextNewYearMs,
  computeNextTopOfHourMs,
  DEFAULT_COUNTDOWN_STATE,
  formatCountdownDisplay,
} from '../utils/countdown'

function makeState(patch: Partial<CountdownState>): CountdownState {
  return {
    ...DEFAULT_COUNTDOWN_STATE,
    ...patch,
  }
}

describe('countdown time utils', () => {
  it('computes remaining ms accurately across idle, paused, celebrating, and running with clock offset', () => {
    const idleState = makeState({ status: 'idle', duration_sec: 180, remaining_ms: 180_000 })
    expect(computeCountdownRemainingMs(idleState, 1_000_000, 0)).toBe(180_000)

    const pausedState = makeState({ status: 'paused', remaining_ms: 42_500 })
    expect(computeCountdownRemainingMs(pausedState, 1_000_000, 500)).toBe(42_500)

    const celebratingState = makeState({ status: 'celebrating', remaining_ms: 0 })
    expect(computeCountdownRemainingMs(celebratingState, 1_000_000, 0)).toBe(0)

    // 客户端本地比服务端慢 2000ms（clockOffsetMs = +2000），剩余应按校正后的服务端时间计算
    const runningState = makeState({
      status: 'running',
      end_at_ms: 1_010_000,
      server_now_ms: 1_002_000,
    })
    expect(computeCountdownRemainingMs(runningState, 1_000_000, 2000)).toBe(8000)

    // 超过结束时间时钳位到 0
    expect(computeCountdownRemainingMs(runningState, 1_015_000, 2000)).toBe(0)
  })

  it('formats remaining ms into days, HH:MM:SS, or MM:SS', () => {
    expect(formatCountdownDisplay(0)).toEqual({
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      totalSeconds: 0,
      text: '00:00',
    })

    // 9.2 秒应向上取整为 10 秒，避免最后 1 秒过早显示 00:00
    expect(formatCountdownDisplay(9_200)).toMatchObject({
      totalSeconds: 10,
      text: '00:10',
    })

    // 1 小时 02 分 03 秒
    expect(formatCountdownDisplay(3_723_000)).toMatchObject({
      days: 0,
      hours: 1,
      minutes: 2,
      seconds: 3,
      text: '01:02:03',
    })

    // 2 天 03:04:05
    const twoDaysMs = (2 * 86400 + 3 * 3600 + 4 * 60 + 5) * 1000
    expect(formatCountdownDisplay(twoDaysMs)).toMatchObject({
      days: 2,
      hours: 3,
      minutes: 4,
      seconds: 5,
      text: '03:04:05',
    })
  })

  it('computes shortcut target timestamps for midnight, new year, and next top of hour', () => {
    const base = new Date(2026, 11, 30, 14, 25, 10, 0) // 2026-12-30 14:25:10 本地时间

    const midnight = new Date(computeNextMidnightMs(base))
    expect(midnight.getFullYear()).toBe(2026)
    expect(midnight.getMonth()).toBe(11)
    expect(midnight.getDate()).toBe(31)
    expect(midnight.getHours()).toBe(0)
    expect(midnight.getMinutes()).toBe(0)

    const newYear = new Date(computeNextNewYearMs(base))
    expect(newYear.getFullYear()).toBe(2027)
    expect(newYear.getMonth()).toBe(0)
    expect(newYear.getDate()).toBe(1)
    expect(newYear.getHours()).toBe(0)
    expect(newYear.getMinutes()).toBe(0)

    const nextHour = new Date(computeNextTopOfHourMs(base))
    expect(nextHour.getHours()).toBe(15)
    expect(nextHour.getMinutes()).toBe(0)
    expect(nextHour.getSeconds()).toBe(0)
  })
})
