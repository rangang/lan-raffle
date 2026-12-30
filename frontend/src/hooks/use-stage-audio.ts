import { type MutableRefObject, useCallback, useEffect, useRef, useState } from 'react'

export type CueSfxKind = 'switch' | 'reveal' | 'go'

export interface CustomAudioSources {
  bgmUrl?: string | null
  fanfareUrl?: string | null
  sfxUrl?: string | null
}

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
  playCountdownTick: (remainingSec: number) => void
  startDrawBuildUp: (durationSec?: number) => () => void
  setAmbientRunning: (running: boolean) => void
  toggleAmbientPulse: () => void
}

function clampVolume(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.max(0, Math.min(1, value))
}

/**
 * 清理单个 HTMLAudioElement 实例，释放媒体解码句柄
 * @param audio 音频元素实例
 */
function disposeHtmlAudio(audio: HTMLAudioElement | null): void {
  if (!audio) return
  try {
    audio.pause()
    audio.currentTime = 0
    audio.removeAttribute('src')
    audio.load()
  } catch {
    // NOTE: 卸载或切轨时忽略浏览器媒体重置异常
  }
}

/**
 * 分轨舞台音效控台（优先播放自定义 MP3/WAV/OGG 音频，未配置或播放异常时无缝回退纯离线 Web Audio API 合成，仅限大屏与控制台引入）
 * @param initialMuted 初始是否静音（大屏默认静音以避免浏览器自动播放策略拦截）
 * @param customSources 可选自定义背景音乐、中奖音效与切场提示音地址
 * @returns 分轨音量状态与播放控制方法
 */
export function useStageAudio(
  initialMuted = true,
  customSources?: CustomAudioSources,
): StageAudioControls {
  const [masterMuted, setMasterMutedState] = useState<boolean>(initialMuted)
  const [bgmVolume, setBgmVolumeState] = useState<number>(0.35)
  const [fanfareVolume, setFanfareVolumeState] = useState<number>(0.85)
  const [sfxVolume, setSfxVolumeState] = useState<number>(0.75)
  const [ambientRunning, setAmbientRunning] = useState<boolean>(false)

  const ctxRef = useRef<AudioContext | null>(null)
  const ambientTimerRef = useRef<number | null>(null)
  const ambientRunningRef = useRef<boolean>(false)
  const masterMutedRef = useRef<boolean>(initialMuted)
  const bgmVolumeRef = useRef<number>(0.35)
  const fanfareVolumeRef = useRef<number>(0.85)
  const sfxVolumeRef = useRef<number>(0.75)

  const bgmAudioRef = useRef<HTMLAudioElement | null>(null)
  const bgmSrcRef = useRef<string>('')
  const fanfareAudioRef = useRef<HTMLAudioElement | null>(null)
  const fanfareSrcRef = useRef<string>('')
  const sfxAudioRef = useRef<HTMLAudioElement | null>(null)
  const sfxSrcRef = useRef<string>('')

  const bgmUrl = customSources?.bgmUrl?.trim() || ''
  const fanfareUrl = customSources?.fanfareUrl?.trim() || ''
  const sfxUrl = customSources?.sfxUrl?.trim() || ''

  const customSourcesRef = useRef<{ bgmUrl: string; fanfareUrl: string; sfxUrl: string }>({
    bgmUrl,
    fanfareUrl,
    sfxUrl,
  })
  customSourcesRef.current = { bgmUrl, fanfareUrl, sfxUrl }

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

  /**
   * 获取或复用 HTMLAudioElement，避免重复创建音频节点造成内存抖动
   */
  const acquireHtmlAudio = useCallback(
    (
      audioRef: MutableRefObject<HTMLAudioElement | null>,
      srcRef: MutableRefObject<string>,
      url: string,
      loop: boolean,
    ): HTMLAudioElement | null => {
      if (typeof Audio === 'undefined' || !url) return null
      if (!audioRef.current) {
        audioRef.current = new Audio(url)
        srcRef.current = url
      } else if (srcRef.current !== url) {
        audioRef.current.pause()
        audioRef.current.src = url
        audioRef.current.load()
        srcRef.current = url
      }
      audioRef.current.loop = loop
      return audioRef.current
    },
    [],
  )

  const syncHtmlAudioMix = useCallback(() => {
    if (bgmAudioRef.current) {
      bgmAudioRef.current.muted = masterMutedRef.current
      bgmAudioRef.current.volume = clampVolume(bgmVolumeRef.current)
    }
    if (fanfareAudioRef.current) {
      fanfareAudioRef.current.muted = masterMutedRef.current
      fanfareAudioRef.current.volume = clampVolume(fanfareVolumeRef.current)
    }
    if (sfxAudioRef.current) {
      sfxAudioRef.current.muted = masterMutedRef.current
      sfxAudioRef.current.volume = clampVolume(sfxVolumeRef.current)
    }
  }, [])

  const stopSynthAmbient = useCallback(() => {
    if (ambientTimerRef.current !== null) {
      window.clearInterval(ambientTimerRef.current)
      ambientTimerRef.current = null
    }
  }, [])

  const setMasterMuted = useCallback(
    (muted: boolean) => {
      masterMutedRef.current = muted
      setMasterMutedState(muted)
      syncHtmlAudioMix()
      if (!muted) {
        ensureContext()
        if (ambientRunningRef.current && customSourcesRef.current.bgmUrl) {
          // NOTE: 配置了自定义 BGM 时，解锁音频只播放自定义 BGM，先清理任何潜在的合成器脉冲定时器防双音轨重叠
          stopSynthAmbient()
          const audio =
            bgmAudioRef.current ??
            acquireHtmlAudio(bgmAudioRef, bgmSrcRef, customSourcesRef.current.bgmUrl, true)
          if (audio && audio.paused) {
            audio.loop = true
            audio.muted = false
            audio.volume = clampVolume(bgmVolumeRef.current)
            void audio.play().catch(() => {
              // NOTE: 若自定义 BGM 无法恢复，等待用户再次点击触发
            })
          }
        }
      }
    },
    [acquireHtmlAudio, ensureContext, stopSynthAmbient, syncHtmlAudioMix],
  )

  const toggleMasterMuted = useCallback(() => {
    setMasterMuted(!masterMutedRef.current)
  }, [setMasterMuted])

  const setBgmVolume = useCallback(
    (volume: number) => {
      const next = clampVolume(volume)
      bgmVolumeRef.current = next
      setBgmVolumeState(next)
      syncHtmlAudioMix()
    },
    [syncHtmlAudioMix],
  )

  const setFanfareVolume = useCallback(
    (volume: number) => {
      const next = clampVolume(volume)
      fanfareVolumeRef.current = next
      setFanfareVolumeState(next)
      syncHtmlAudioMix()
    },
    [syncHtmlAudioMix],
  )

  const setSfxVolume = useCallback(
    (volume: number) => {
      const next = clampVolume(volume)
      sfxVolumeRef.current = next
      setSfxVolumeState(next)
      syncHtmlAudioMix()
    },
    [syncHtmlAudioMix],
  )

  /**
   * 内置 Web Audio 玫瑰香槟大三和弦琶音（C5-E5-G5-C6 + 温暖泛音尾韵）
   */
  const playSynthFanfare = useCallback(() => {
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
   * 开奖定格瞬间奏响中奖音效：优先播放自定义音频，失败或未配置时无缝回退内置和弦合成
   */
  const playFanfare = useCallback(() => {
    if (masterMutedRef.current || fanfareVolumeRef.current <= 0.001) return
    const customUrl = customSourcesRef.current.fanfareUrl
    if (customUrl) {
      const audio = acquireHtmlAudio(fanfareAudioRef, fanfareSrcRef, customUrl, false)
      if (audio) {
        audio.muted = masterMutedRef.current
        audio.volume = clampVolume(fanfareVolumeRef.current)
        try {
          audio.currentTime = 0
          const playPromise = audio.play()
          if (playPromise && typeof playPromise.catch === 'function') {
            void playPromise.catch(() => {
              playSynthFanfare()
            })
          }
          return
        } catch {
          playSynthFanfare()
          return
        }
      }
    }
    playSynthFanfare()
  }, [acquireHtmlAudio, playSynthFanfare])

  /**
   * 内置 Web Audio 切场、揭晓或开赛吹哨提示音
   */
  const playSynthCueSfx = useCallback(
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

  /**
   * 播放游戏切场、揭晓答案或开赛吹哨提示音：优先播放自定义音频，失败时回退内置提示音
   * @param kind 提示音类型
   */
  const playCueSfx = useCallback(
    (kind: CueSfxKind) => {
      if (masterMutedRef.current || sfxVolumeRef.current <= 0.001) return
      const customUrl = customSourcesRef.current.sfxUrl
      if (customUrl) {
        const audio = acquireHtmlAudio(sfxAudioRef, sfxSrcRef, customUrl, false)
        if (audio) {
          audio.muted = masterMutedRef.current
          audio.volume = clampVolume(sfxVolumeRef.current)
          try {
            audio.currentTime = 0
            const playPromise = audio.play()
            if (playPromise && typeof playPromise.catch === 'function') {
              void playPromise.catch(() => {
                playSynthCueSfx(kind)
              })
            }
            return
          } catch {
            playSynthCueSfx(kind)
            return
          }
        }
      }
      playSynthCueSfx(kind)
    },
    [acquireHtmlAudio, playSynthCueSfx],
  )

  /**
   * 播放开奖蓄力节奏音效（加速鼓点 + 星辰拨片滴答 + 柔和上升铺底 + 结尾减速悬念），
   * 返回停止句柄以便提前取消或卸载时静默收尾
   * @param durationSec 开奖演出总时长（秒），默认 5.2 秒
   * @returns 停止当前蓄力音效的清理函数
   */
  const startDrawBuildUp = useCallback(
    (durationSec = 5.2): (() => void) => {
      const level = Math.max(sfxVolumeRef.current, fanfareVolumeRef.current * 0.85)
      if (masterMutedRef.current || level <= 0.001) {
        return () => undefined
      }
      const ctx = ensureContext()
      if (!ctx) {
        return () => undefined
      }

      const now = ctx.currentTime
      const activeNodes: AudioScheduledSourceNode[] = []
      const masterGain = ctx.createGain()
      masterGain.gain.setValueAtTime(1, now)
      masterGain.connect(ctx.destination)

      // 1. 生成贴合「起势加速 → 高潮巡航 → 减速定格」节奏曲线的滴答时间点
      const tickOffsets: number[] = []
      let cursor = 0.05
      const accelEnd = durationSec * 0.29
      const cruiseEnd = durationSec * 0.7
      const stopBefore = Math.max(0.4, durationSec - 0.16)

      while (cursor < stopBefore) {
        tickOffsets.push(cursor)
        if (cursor < accelEnd) {
          const t = cursor / accelEnd
          cursor += 0.24 - t * 0.12
        } else if (cursor < cruiseEnd) {
          cursor += 0.118
        } else {
          const t = (cursor - cruiseEnd) / Math.max(0.2, stopBefore - cruiseEnd)
          cursor += 0.125 + t * t * 0.29
        }
      }

      // 2. 调度清脆星辰拨片滴答音 + 每 4 拍低频激情鼓点
      const baseScale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5]
      tickOffsets.forEach((offset, idx) => {
        const t0 = now + offset
        const progress = Math.min(1, offset / durationSec)
        const isFinalBeat = idx === tickOffsets.length - 1
        const isAccent = idx % 4 === 0 || isFinalBeat

        // 清脆拨片音（音高随紧张度小幅攀升，末拍稳重收束）
        const tickOsc = ctx.createOscillator()
        const tickGain = ctx.createGain()
        const noteFreq = isFinalBeat
          ? 783.99
          : baseScale[idx % baseScale.length] * (1 + progress * 0.14)
        const tickPeak = level * (isAccent ? 0.16 : 0.095)
        const tickDur = isFinalBeat ? 0.24 : 0.075

        tickOsc.type = isAccent ? 'triangle' : 'sine'
        tickOsc.frequency.setValueAtTime(noteFreq, t0)
        tickGain.gain.setValueAtTime(0.0001, t0)
        tickGain.gain.exponentialRampToValueAtTime(tickPeak, t0 + 0.008)
        tickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + tickDur)

        tickOsc.connect(tickGain)
        tickGain.connect(masterGain)
        tickOsc.start(t0)
        tickOsc.stop(t0 + tickDur + 0.02)
        activeNodes.push(tickOsc)

        // 重拍低频鼓点（kick 扫频），营造现场律动与兴奋感
        if (isAccent) {
          const kickOsc = ctx.createOscillator()
          const kickGain = ctx.createGain()
          const kickDur = isFinalBeat ? 0.28 : 0.16
          const kickPeak = level * (isFinalBeat ? 0.3 : 0.22)

          kickOsc.type = 'sine'
          kickOsc.frequency.setValueAtTime(isFinalBeat ? 112 : 96, t0)
          kickOsc.frequency.exponentialRampToValueAtTime(42, t0 + kickDur)

          kickGain.gain.setValueAtTime(0.0001, t0)
          kickGain.gain.exponentialRampToValueAtTime(kickPeak, t0 + 0.01)
          kickGain.gain.exponentialRampToValueAtTime(0.0001, t0 + kickDur)

          kickOsc.connect(kickGain)
          kickGain.connect(masterGain)
          kickOsc.start(t0)
          kickOsc.stop(t0 + kickDur + 0.02)
          activeNodes.push(kickOsc)
        }
      })

      // 3. 柔和上升合成铺底（Riser），持续拉升期待张力并在揭晓前干净收束
      const riserOsc = ctx.createOscillator()
      const riserFilter = ctx.createBiquadFilter()
      const riserGain = ctx.createGain()
      const riserEnd = now + Math.max(0.5, durationSec - 0.12)

      riserOsc.type = 'sawtooth'
      riserOsc.frequency.setValueAtTime(146.83, now)
      riserOsc.frequency.exponentialRampToValueAtTime(440, riserEnd)

      riserFilter.type = 'lowpass'
      riserFilter.frequency.setValueAtTime(320, now)
      riserFilter.frequency.exponentialRampToValueAtTime(1650, riserEnd)

      riserGain.gain.setValueAtTime(0.0001, now)
      riserGain.gain.exponentialRampToValueAtTime(level * 0.065, now + durationSec * 0.65)
      riserGain.gain.exponentialRampToValueAtTime(0.0001, riserEnd)

      riserOsc.connect(riserFilter)
      riserFilter.connect(riserGain)
      riserGain.connect(masterGain)
      riserOsc.start(now)
      riserOsc.stop(riserEnd + 0.03)
      activeNodes.push(riserOsc)

      let stopped = false
      return () => {
        if (stopped) return
        stopped = true
        const stopAt = ctx.currentTime
        try {
          masterGain.gain.cancelScheduledValues(stopAt)
          masterGain.gain.setValueAtTime(Math.max(0.0001, masterGain.gain.value), stopAt)
          masterGain.gain.exponentialRampToValueAtTime(0.0001, stopAt + 0.04)
          activeNodes.forEach((node) => {
            try {
              node.stop(stopAt + 0.05)
            } catch {
              // 忽略已自然结束的音频节点
            }
          })
        } catch {
          // 忽略音频上下文已关闭时的清理异常
        }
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

  const stopAmbientInternal = useCallback(() => {
    stopSynthAmbient()
    if (bgmAudioRef.current) {
      bgmAudioRef.current.pause()
      bgmAudioRef.current.currentTime = 0
    }
  }, [stopSynthAmbient])

  const startSynthAmbient = useCallback(() => {
    // NOTE: 启动内置合成器脉冲前强制暂停自定义 BGM，彻底杜绝双音轨重叠
    if (bgmAudioRef.current && !bgmAudioRef.current.paused) {
      bgmAudioRef.current.pause()
    }
    stopSynthAmbient()
    ensureContext()
    triggerAmbientBeat()
    ambientTimerRef.current = window.setInterval(() => {
      triggerAmbientBeat()
    }, 760)
  }, [ensureContext, stopSynthAmbient, triggerAmbientBeat])

  const startActiveAmbient = useCallback(() => {
    stopAmbientInternal()
    const customUrl = customSourcesRef.current.bgmUrl
    if (customUrl) {
      const audio = acquireHtmlAudio(bgmAudioRef, bgmSrcRef, customUrl, true)
      if (audio) {
        audio.loop = true
        audio.muted = masterMutedRef.current
        audio.volume = clampVolume(bgmVolumeRef.current)
        try {
          audio.currentTime = 0
          const playPromise = audio.play()
          if (playPromise && typeof playPromise.then === 'function') {
            void playPromise
              .then(() => {
                // NOTE: 自定义 BGM 播放成功后再次确保合成器循环处于关闭状态
                stopSynthAmbient()
              })
              .catch((err: unknown) => {
                // NOTE: 若因浏览器自动播放策略（NotAllowedError）暂未解锁，不启动内置合成器，避免用户交互解锁后双音轨重叠
                const errName = err instanceof Error ? err.name : ''
                if (errName === 'NotAllowedError') {
                  return
                }
                if (ambientRunningRef.current && customSourcesRef.current.bgmUrl === customUrl) {
                  startSynthAmbient()
                }
              })
          }
          return
        } catch {
          startSynthAmbient()
          return
        }
      }
    }
    startSynthAmbient()
  }, [acquireHtmlAudio, startSynthAmbient, stopAmbientInternal, stopSynthAmbient])

  /**
   * 显式设定背景音乐播放状态（供大屏响应主控台远程遥控同步）
   * @param running 是否播放背景音乐
   */
  const setAmbientRunningState = useCallback(
    (running: boolean) => {
      if (ambientRunningRef.current === running) return
      ambientRunningRef.current = running
      setAmbientRunning(running)
      if (running) {
        startActiveAmbient()
      } else {
        stopAmbientInternal()
      }
    },
    [startActiveAmbient, stopAmbientInternal],
  )

  /**
   * 启停背景音乐（优先循环播放自定义 BGM 音频，未上传时无缝使用内置低频盛典脉冲）
   */
  const toggleAmbientPulse = useCallback(() => {
    setAmbientRunningState(!ambientRunningRef.current)
  }, [setAmbientRunningState])

  // NOTE: 运行中热更新或清除自定义 BGM 时，立即无缝切轨或回退内置脉冲
  useEffect(() => {
    if (ambientRunningRef.current) {
      startActiveAmbient()
    }
  }, [bgmUrl, startActiveAmbient])

  useEffect(() => {
    return () => {
      ambientRunningRef.current = false
      stopAmbientInternal()
      disposeHtmlAudio(bgmAudioRef.current)
      bgmAudioRef.current = null
      disposeHtmlAudio(fanfareAudioRef.current)
      fanfareAudioRef.current = null
      disposeHtmlAudio(sfxAudioRef.current)
      sfxAudioRef.current = null
      if (ctxRef.current) {
        void ctxRef.current.close().catch(() => {
          // NOTE: 卸载时静默回收音频上下文，防止浏览器音频句柄泄漏
        })
        ctxRef.current = null
      }
    }
  }, [stopAmbientInternal])

  /**
   * 播放倒计时最后 10 秒节拍提示音（10~4 秒稳重脉冲，3~1 秒高音升调冲刺）
   * @param remainingSec 当前倒数剩余整数秒
   */
  const playCountdownTick = useCallback(
    (remainingSec: number) => {
      if (masterMutedRef.current) return
      const vol = clampVolume(sfxVolumeRef.current)
      if (vol <= 0.001) return
      const ctx = ensureContext()
      if (!ctx) return

      const now = ctx.currentTime
      const isFinalThree = remainingSec <= 3
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = isFinalThree ? 'triangle' : 'sine'
      osc.frequency.setValueAtTime(isFinalThree ? 880 : 523.25, now)
      osc.frequency.exponentialRampToValueAtTime(isFinalThree ? 1174.66 : 392, now + 0.14)

      gain.gain.setValueAtTime(0.0001, now)
      gain.gain.linearRampToValueAtTime(0.28 * vol, now + 0.012)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.2)

      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.22)
    },
    [ensureContext],
  )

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
    playCountdownTick,
    startDrawBuildUp,
    setAmbientRunning: setAmbientRunningState,
    toggleAmbientPulse,
  }
}
