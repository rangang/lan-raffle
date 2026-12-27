import { useCallback, useEffect, useRef, useState } from 'react'

export type CueSfxKind = 'switch' | 'reveal' | 'go'

interface WebkitAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext
}

export interface StageAudioControls {
  masterMuted: boolean
  bgmVolume: number
  fanfareVolume: number
  sfxVolume: number
  ambientRunning: boolean
  setMasterMuted: (muted: boolean) => void
  toggleMasterMuted: () => void
  setBgmVolume: (volume: number) => void
  setFanfareVolume: (volume: number) => void
  setSfxVolume: (volume: number) => void
  playFanfare: () => void
  playCueSfx: (kind: CueSfxKind) => void
  toggleAmbientPulse: () => void
}

function clampVolume(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.max(0, Math.min(1, value))
}

/**
 * 纯离线 Web Audio API 分轨舞台音效控台（零 MP3 依赖，仅限大屏与控制台引入）
 * @param initialMuted 初始是否静音（大屏默认静音以避免浏览器自动播放策略拦截）
 * @returns 分轨音量状态与播放控制方法
 */
export function useStageAudio(initialMuted = true): StageAudioControls {
  const [masterMuted, setMasterMutedState] = useState<boolean>(initialMuted)
  const [bgmVolume, setBgmVolumeState] = useState<number>(0.35)
  const [fanfareVolume, setFanfareVolumeState] = useState<number>(0.85)
  const [sfxVolume, setSfxVolumeState] = useState<number>(0.75)
  const [ambientRunning, setAmbientRunning] = useState<boolean>(false)

  const ctxRef = useRef<AudioContext | null>(null)
  const ambientTimerRef = useRef<number | null>(null)
  const masterMutedRef = useRef<boolean>(initialMuted)
  const bgmVolumeRef = useRef<number>(0.35)
  const fanfareVolumeRef = useRef<number>(0.85)
  const sfxVolumeRef = useRef<number>(0.75)

  /**
   * 懒创建并唤醒浏览器原生 AudioContext
   */
  const ensureContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null
    const AudioCtx = window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext
    if (!AudioCtx) return null
    if (!ctxRef.current) {
      ctxRef.current = new AudioCtx()
    }
    if (ctxRef.current.state === 'suspended') {
      void ctxRef.current.resume().catch(() => {
        // NOTE: 自动播放策略限制下静默忽略，待用户下次点击后自动恢复
      })
    }
    return ctxRef.current
  }, [])

  const setMasterMuted = useCallback(
    (muted: boolean) => {
      masterMutedRef.current = muted
      setMasterMutedState(muted)
      if (!muted) {
        ensureContext()
      }
    },
    [ensureContext],
  )

  const toggleMasterMuted = useCallback(() => {
    setMasterMuted(!masterMutedRef.current)
  }, [setMasterMuted])

  const setBgmVolume = useCallback((volume: number) => {
    const next = clampVolume(volume)
    bgmVolumeRef.current = next
    setBgmVolumeState(next)
  }, [])

  const setFanfareVolume = useCallback((volume: number) => {
    const next = clampVolume(volume)
    fanfareVolumeRef.current = next
    setFanfareVolumeState(next)
  }, [])

  const setSfxVolume = useCallback((volume: number) => {
    const next = clampVolume(volume)
    sfxVolumeRef.current = next
    setSfxVolumeState(next)
  }, [])

  /**
   * 开奖定格瞬间奏响明亮的玫瑰香槟大三和弦琶音（C5-E5-G5-C6 + 温暖泛音尾韵）
   */
  const playFanfare = useCallback(() => {
    if (masterMutedRef.current || fanfareVolumeRef.current <= 0.001) return
    const ctx = ensureContext()
    if (!ctx) return

    const now = ctx.currentTime
    const gainScale = fanfareVolumeRef.current * 0.24
    const notes = [523.25, 659.25, 783.99, 1046.5]

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.085
      const duration = idx === notes.length - 1 ? 0.95 : 0.48

      const osc = ctx.createOscillator()
      const harmonic = ctx.createOscillator()
      const gain = ctx.createGain()
      const harmonicGain = ctx.createGain()

      osc.type = 'triangle'
      osc.frequency.setValueAtTime(freq, start)

      harmonic.type = 'sine'
      harmonic.frequency.setValueAtTime(freq * 2, start)

      gain.gain.setValueAtTime(0.0001, start)
      gain.gain.exponentialRampToValueAtTime(gainScale, start + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)

      harmonicGain.gain.setValueAtTime(0.0001, start)
      harmonicGain.gain.exponentialRampToValueAtTime(gainScale * 0.35, start + 0.025)
      harmonicGain.gain.exponentialRampToValueAtTime(0.0001, start + duration * 0.85)

      osc.connect(gain)
      harmonic.connect(harmonicGain)
      gain.connect(ctx.destination)
      harmonicGain.connect(ctx.destination)

      osc.start(start)
      harmonic.start(start)
      osc.stop(start + duration + 0.03)
      harmonic.stop(start + duration + 0.03)
    })
  }, [ensureContext])

  /**
   * 播放游戏切场、揭晓答案或开赛吹哨提示音
   * @param kind 提示音类型
   */
  const playCueSfx = useCallback(
    (kind: CueSfxKind) => {
      if (masterMutedRef.current || sfxVolumeRef.current <= 0.001) return
      const ctx = ensureContext()
      if (!ctx) return

      const now = ctx.currentTime
      const peak = sfxVolumeRef.current * 0.22

      const scheduleTone = (
        freqStart: number,
        freqEnd: number,
        offset: number,
        duration: number,
        type: OscillatorType,
      ) => {
        const osc = ctx.createOscillator()
        const gain = ctx.createGain()
        const t0 = now + offset
        osc.type = type
        osc.frequency.setValueAtTime(freqStart, t0)
        if (freqEnd !== freqStart) {
          osc.frequency.exponentialRampToValueAtTime(freqEnd, t0 + duration)
        }
        gain.gain.setValueAtTime(0.0001, t0)
        gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015)
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
        osc.connect(gain)
        gain.connect(ctx.destination)
        osc.start(t0)
        osc.stop(t0 + duration + 0.02)
      }

      if (kind === 'switch') {
        scheduleTone(440, 587.33, 0, 0.14, 'sine')
        scheduleTone(659.25, 880, 0.11, 0.18, 'triangle')
      } else if (kind === 'reveal') {
        scheduleTone(587.33, 587.33, 0, 0.22, 'triangle')
        scheduleTone(880, 1174.66, 0.08, 0.34, 'sine')
      } else {
        // NOTE: 开赛吹哨采用三连短促上升音，现场辨识度高
        scheduleTone(784, 784, 0, 0.1, 'sine')
        scheduleTone(784, 784, 0.15, 0.1, 'sine')
        scheduleTone(1046.5, 1174.66, 0.3, 0.28, 'triangle')
      }
    },
    [ensureContext],
  )

  const triggerAmbientBeat = useCallback(() => {
    if (masterMutedRef.current || bgmVolumeRef.current <= 0.001) return
    const ctx = ensureContext()
    if (!ctx) return

    const now = ctx.currentTime
    const peak = bgmVolumeRef.current * 0.2

    const schedulePulse = (offset: number, freq: number, duration: number, level: number) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      const t0 = now + offset
      osc.type = 'sine'
      osc.frequency.setValueAtTime(freq, t0)
      osc.frequency.exponentialRampToValueAtTime(Math.max(36, freq * 0.72), t0 + duration)
      gain.gain.setValueAtTime(0.0001, t0)
      gain.gain.exponentialRampToValueAtTime(level, t0 + 0.03)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t0)
      osc.stop(t0 + duration + 0.02)
    }

    // NOTE: 柔和双拍心跳脉冲，避免长时间高频鸣响造成现场听觉疲劳
    schedulePulse(0, 72, 0.22, peak)
    schedulePulse(0.24, 58, 0.26, peak * 0.65)
  }, [ensureContext])

  /**
   * 启停柔和低频盛典心跳/蓄力氛围脉冲
   */
  const toggleAmbientPulse = useCallback(() => {
    if (ambientTimerRef.current !== null) {
      window.clearInterval(ambientTimerRef.current)
      ambientTimerRef.current = null
      setAmbientRunning(false)
      return
    }
    ensureContext()
    triggerAmbientBeat()
    ambientTimerRef.current = window.setInterval(() => {
      triggerAmbientBeat()
    }, 760)
    setAmbientRunning(true)
  }, [ensureContext, triggerAmbientBeat])

  useEffect(() => {
    return () => {
      if (ambientTimerRef.current !== null) {
        window.clearInterval(ambientTimerRef.current)
        ambientTimerRef.current = null
      }
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {
          // NOTE: 卸载时静默回收音频上下文，防止浏览器音频句柄泄漏
        })
        ctxRef.current = null
      }
    }
  }, [])

  return {
    masterMuted,
    bgmVolume,
    fanfareVolume,
    sfxVolume,
    ambientRunning,
    setMasterMuted,
    toggleMasterMuted,
    setBgmVolume,
    setFanfareVolume,
    setSfxVolume,
    playFanfare,
    playCueSfx,
    toggleAmbientPulse,
  }
}
