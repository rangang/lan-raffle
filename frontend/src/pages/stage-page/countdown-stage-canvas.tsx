import { useEffect, useMemo, useRef, useState } from 'react'
import type { CountdownState } from '../../types/domain'
import { computeCountdownRemainingMs, formatCountdownDisplay } from '../../utils/countdown'
import { resolveCanvasThemePalette, type ThemeSkin } from '../../utils/theme-skin'

interface CountdownStageCanvasProps {
  countdown: CountdownState
  themeSkin: ThemeSkin
  customPrimaryColor?: string | null
  onTick?: (remainingSec: number) => void
  onCelebrate?: () => void
}

interface AmbientParticle {
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  alpha: number
  twinklePhase: number
}

interface PulseRing {
  radius: number
  maxRadius: number
  alpha: number
}

interface FireworkRocket {
  x: number
  y: number
  vx: number
  vy: number
  targetY: number
  color: string
  trail: Array<{ x: number; y: number }>
}

interface FireworkSpark {
  x: number
  y: number
  vx: number
  vy: number
  color: string
  alpha: number
  decay: number
  size: number
  gravity: number
  drag: number
  twinkle: boolean
}

const FIREWORK_FESTIVE_COLORS = [
  '#f5d0a9',
  '#f3c6b6',
  '#fb7185',
  '#fbbf24',
  '#38bdf8',
  '#a78bfa',
  '#34d399',
  '#f472b6',
]

/**
 * 大屏独立倒计时与全屏烟花庆祝舞台：
 * 支持常规倒数、最后 10 秒脉冲冲刺（带节拍音效）及归零全屏多波次 Canvas 礼花烟花与祝福语
 * @param props 倒计时状态、皮肤与音效回调
 * @returns 大屏倒计时舞台组件
 */
export function CountdownStageCanvas({
  countdown,
  themeSkin,
  customPrimaryColor,
  onTick,
  onCelebrate,
}: CountdownStageCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const containerRef = useRef<HTMLDivElement | null>(null)
  const clockOffsetRef = useRef<number>(
    countdown.server_now_ms > 0 ? countdown.server_now_ms - Date.now() : 0,
  )
  const countdownRef = useRef<CountdownState>(countdown)
  countdownRef.current = countdown

  const [remainingMs, setRemainingMs] = useState<number>(() =>
    computeCountdownRemainingMs(countdown, Date.now(), clockOffsetRef.current),
  )

  const onTickRef = useRef(onTick)
  onTickRef.current = onTick
  const onCelebrateRef = useRef(onCelebrate)
  onCelebrateRef.current = onCelebrate

  const lastTickSecRef = useRef<number | null>(null)
  const pulseRingsRef = useRef<PulseRing[]>([])
  const burstTriggerRef = useRef<boolean>(false)

  // NOTE: 每当服务端下发最新基准时钟时重新校准偏移量，避免跨终端系统时间差导致跳秒
  useEffect(() => {
    if (countdown.server_now_ms > 0) {
      clockOffsetRef.current = countdown.server_now_ms - Date.now()
    }
    setRemainingMs(computeCountdownRemainingMs(countdown, Date.now(), clockOffsetRef.current))
    if (countdown.status !== 'running') {
      lastTickSecRef.current = null
    }
  }, [countdown])

  // 高频刷新倒计时读数（每秒约 20 帧，兼顾平滑度与低 React 重渲染开销）
  useEffect(() => {
    const timer = window.setInterval(() => {
      const nextMs = computeCountdownRemainingMs(
        countdownRef.current,
        Date.now(),
        clockOffsetRef.current,
      )
      setRemainingMs(nextMs)
    }, 50)
    return () => {
      window.clearInterval(timer)
    }
  }, [])

  const formatted = useMemo(() => formatCountdownDisplay(remainingMs), [remainingMs])

  const isCelebrating =
    countdown.status === 'celebrating' ||
    (countdown.status === 'running' && remainingMs <= 0)

  const isFinalTen =
    !isCelebrating &&
    countdown.status === 'running' &&
    formatted.totalSeconds >= 1 &&
    formatted.totalSeconds <= 10

  // 首次挂载已是庆祝态时不误播礼花音效，仅在非庆祝态切入庆祝态瞬间触发一次
  const prevCelebratingRef = useRef<boolean>(isCelebrating)
  useEffect(() => {
    if (isCelebrating && !prevCelebratingRef.current) {
      burstTriggerRef.current = true
      onCelebrateRef.current?.()
    }
    prevCelebratingRef.current = isCelebrating
  }, [isCelebrating])

  // 最后 10 秒每次整秒跳变触发冲击波与倒数节拍音
  useEffect(() => {
    if (!isFinalTen) {
      lastTickSecRef.current = null
      return
    }
    if (lastTickSecRef.current !== formatted.totalSeconds) {
      lastTickSecRef.current = formatted.totalSeconds
      pulseRingsRef.current.push({
        radius: 120,
        maxRadius: 520,
        alpha: 0.72,
      })
      onTickRef.current?.(formatted.totalSeconds)
    }
  }, [isFinalTen, formatted.totalSeconds])

  // 将当前渲染态同步给 Canvas 动画循环读取，避免因状态变更反复重建动画循环
  const animStateRef = useRef({
    isCelebrating,
    isFinalTen,
    remainingMs,
    durationSec: countdown.duration_sec,
    mode: countdown.mode,
    status: countdown.status,
  })
  animStateRef.current = {
    isCelebrating,
    isFinalTen,
    remainingMs,
    durationSec: countdown.duration_sec,
    mode: countdown.mode,
    status: countdown.status,
  }

  // 全屏 Canvas：背景星尘、倒计时能量环、最后 10 秒冲击波与归零全屏多波次烟花
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let width = window.innerWidth
    let height = window.innerHeight
    let dpr = Math.min(window.devicePixelRatio || 1, 2)

    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()
    window.addEventListener('resize', resize)

    const palette = resolveCanvasThemePalette(containerRef.current)
    const fireworkColors = [palette.primary, palette.accentGold, ...FIREWORK_FESTIVE_COLORS]

    const ambientParticles: AmbientParticle[] = Array.from({ length: 78 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: -0.15 - Math.random() * 0.35,
      radius: 1 + Math.random() * 2.2,
      alpha: 0.25 + Math.random() * 0.55,
      twinklePhase: Math.random() * Math.PI * 2,
    }))

    const rockets: FireworkRocket[] = []
    const sparks: FireworkSpark[] = []
    let lastLaunchTime = 0

    const explodeAt = (x: number, y: number, baseColor: string, heavy = false) => {
      const count = heavy ? 110 : 76
      const style = Math.random()
      const secondaryColor = fireworkColors[Math.floor(Math.random() * fireworkColors.length)]

      for (let i = 0; i < count; i += 1) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.14
        let speed = 2.4 + Math.random() * (heavy ? 6.8 : 5.2)
        // 双环礼花造型
        if (style < 0.33) {
          speed = i % 2 === 0 ? 5.6 + Math.random() * 1.1 : 3.0 + Math.random() * 0.9
        }
        const isWillow = style > 0.72
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          color: i % 3 === 0 ? secondaryColor : baseColor,
          alpha: 1,
          decay: isWillow ? 0.008 + Math.random() * 0.006 : 0.012 + Math.random() * 0.01,
          size: isWillow ? 2.2 + Math.random() * 1.6 : 1.8 + Math.random() * 2.2,
          gravity: isWillow ? 0.095 : 0.058,
          drag: isWillow ? 0.968 : 0.976,
          twinkle: Math.random() < 0.45,
        })
      }
    }

    const launchRocket = (preferredX?: number) => {
      const startX = preferredX ?? width * (0.14 + Math.random() * 0.72)
      const targetY = height * (0.14 + Math.random() * 0.36)
      const color = fireworkColors[Math.floor(Math.random() * fireworkColors.length)]
      rockets.push({
        x: startX,
        y: height + 10,
        vx: (Math.random() - 0.5) * 2.0,
        vy: -(11.5 + Math.random() * 4.5),
        targetY,
        color,
        trail: [],
      })
    }

    let rafId = 0
    const render = (now: number) => {
      const st = animStateRef.current
      // 庆祝态使用轻度拖影残像增强烟花尾迹层次，其余状态完全清屏保持通透
      if (st.isCelebrating) {
        ctx.globalCompositeOperation = 'destination-out'
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)'
        ctx.fillRect(0, 0, width, height)
        ctx.globalCompositeOperation = 'source-over'
      } else {
        ctx.clearRect(0, 0, width, height)
      }

      const cx = width / 2
      const cy = height / 2

      // 1. 绘制背景星尘粒子
      const speedScale = st.isFinalTen ? 3.2 : 1
      for (const p of ambientParticles) {
        p.x += p.vx * speedScale
        p.y += p.vy * speedScale
        p.twinklePhase += st.isFinalTen ? 0.09 : 0.03
        if (p.y < -10) {
          p.y = height + 10
          p.x = Math.random() * width
        }
        if (p.x < -10) p.x = width + 10
        if (p.x > width + 10) p.x = -10

        const twinkle = 0.55 + 0.45 * Math.sin(p.twinklePhase)
        ctx.beginPath()
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2)
        ctx.fillStyle = palette.accentGold
        ctx.globalAlpha = p.alpha * twinkle * (st.isCelebrating ? 0.45 : 0.85)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      // 2. 非庆祝态绘制居中能量光环与最后 10 秒扩散冲击波
      if (!st.isCelebrating) {
        const ringRadius = Math.min(width, height) * (st.isFinalTen ? 0.31 : 0.34)
        ctx.save()
        ctx.beginPath()
        ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2)
        ctx.strokeStyle = palette.borderSubtle
        ctx.lineWidth = st.isFinalTen ? 3 : 2
        ctx.globalAlpha = 0.45
        ctx.stroke()

        // 动态进度弧
        const progress =
          st.mode === 'duration' && st.durationSec > 0
            ? Math.max(0, Math.min(1, st.remainingMs / (st.durationSec * 1000)))
            : (((st.remainingMs % 60000) + 60000) % 60000) / 60000
        const startAngle = -Math.PI / 2
        const endAngle = startAngle + Math.PI * 2 * (st.status === 'idle' ? 1 : progress)

        ctx.beginPath()
        ctx.arc(cx, cy, ringRadius, startAngle, endAngle)
        ctx.strokeStyle = st.isFinalTen ? palette.danger : palette.primary
        ctx.lineWidth = st.isFinalTen ? 5.5 : 3.5
        ctx.lineCap = 'round'
        ctx.shadowColor = st.isFinalTen ? palette.danger : palette.primary
        ctx.shadowBlur = st.isFinalTen ? 28 : 16
        ctx.globalAlpha = st.status === 'idle' ? 0.35 : 0.92
        ctx.stroke()
        ctx.restore()

        // 扩散冲击波
        const rings = pulseRingsRef.current
        for (let i = rings.length - 1; i >= 0; i -= 1) {
          const ring = rings[i]
          ring.radius += 9.5
          ring.alpha *= 0.93
          if (ring.alpha <= 0.02 || ring.radius >= ring.maxRadius) {
            rings.splice(i, 1)
            continue
          }
          ctx.save()
          ctx.beginPath()
          ctx.arc(cx, cy, ring.radius, 0, Math.PI * 2)
          ctx.strokeStyle = palette.primary
          ctx.lineWidth = 3
          ctx.globalAlpha = ring.alpha
          ctx.stroke()
          ctx.restore()
        }
      }

      // 3. 归零庆祝态：多波次礼花烟花
      if (st.isCelebrating) {
        if (burstTriggerRef.current) {
          burstTriggerRef.current = false
          explodeAt(width * 0.28, height * 0.3, palette.primary, true)
          explodeAt(width * 0.5, height * 0.22, palette.accentGold, true)
          explodeAt(width * 0.72, height * 0.32, '#fb7185', true)
          lastLaunchTime = now
        }
        if (now - lastLaunchTime > 520) {
          launchRocket()
          if (Math.random() < 0.42) {
            launchRocket()
          }
          lastLaunchTime = now
        }
      }

      // 更新火箭
      for (let i = rockets.length - 1; i >= 0; i -= 1) {
        const r = rockets[i]
        r.trail.push({ x: r.x, y: r.y })
        if (r.trail.length > 7) r.trail.shift()
        r.x += r.vx
        r.y += r.vy
        r.vy += 0.14

        // 绘制火箭尾迹
        for (let t = 0; t < r.trail.length; t += 1) {
          const pt = r.trail[t]
          ctx.beginPath()
          ctx.arc(pt.x, pt.y, 1.5 + (t / r.trail.length) * 1.8, 0, Math.PI * 2)
          ctx.fillStyle = r.color
          ctx.globalAlpha = (t / r.trail.length) * 0.75
          ctx.fill()
        }
        ctx.globalAlpha = 1

        if (r.y <= r.targetY || r.vy >= -1.2) {
          explodeAt(r.x, r.y, r.color, Math.random() < 0.35)
          rockets.splice(i, 1)
        }
      }

      // 更新烟花火花
      for (let i = sparks.length - 1; i >= 0; i -= 1) {
        const s = sparks[i]
        s.vx *= s.drag
        s.vy = s.vy * s.drag + s.gravity
        s.x += s.vx
        s.y += s.vy
        s.alpha -= s.decay
        if (s.alpha <= 0.02) {
          sparks.splice(i, 1)
          continue
        }
        const flicker = s.twinkle && Math.random() < 0.3 ? 0.35 : 1
        ctx.beginPath()
        ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
        ctx.fillStyle = s.color
        ctx.globalAlpha = Math.max(0, s.alpha * flicker)
        ctx.fill()
      }
      ctx.globalAlpha = 1

      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('resize', resize)
    }
  }, [themeSkin, customPrimaryColor])

  const statusBadgeText =
    countdown.status === 'paused'
      ? '倒计时已暂停'
      : countdown.status === 'idle'
        ? '准备就绪 · 等待启动'
        : ''

  return (
    <div
      ref={containerRef}
      style={{
        position: 'relative',
        width: '100vw',
        height: '100vh',
        overflow: 'hidden',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <style>{`
        @keyframes countdown-pulse-pop {
          0% { transform: scale(1.36); opacity: 0.25; }
          32% { transform: scale(0.96); opacity: 1; }
          100% { transform: scale(1); opacity: 1; }
        }
        @keyframes celebration-reveal {
          0% { transform: scale(0.82) translateY(24px); opacity: 0; }
          100% { transform: scale(1) translateY(0); opacity: 1; }
        }
      `}</style>

      <canvas
        ref={canvasRef}
        style={{
          position: 'fixed',
          inset: 0,
          pointerEvents: 'none',
          zIndex: 1,
        }}
      />

      {/* 前景核心视觉文案与倒计时数字 */}
      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          padding: '0 40px',
          maxWidth: '92vw',
          userSelect: 'none',
        }}
      >
        {isCelebrating ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 22,
              padding: '38px 64px',
              borderRadius: 32,
              background:
                'radial-gradient(circle at center, rgba(16, 7, 12, 0.56) 0%, rgba(16, 7, 12, 0.14) 70%, transparent 100%)',
              animation: 'celebration-reveal 0.8s cubic-bezier(0.22, 1, 0.36, 1) both',
            }}
          >
            <div
              className="champagne-text"
              style={{
                fontSize: 'clamp(54px, 8.5vw, 132px)',
                fontWeight: 900,
                letterSpacing: '0.08em',
                lineHeight: 1.12,
                textShadow:
                  '0 0 42px color-mix(in srgb, var(--primary) 58%, transparent), 0 8px 36px rgba(0, 0, 0, 0.55)',
              }}
            >
              {countdown.celebration_title || '新年快乐！'}
            </div>
            {countdown.celebration_subtitle && (
              <div
                style={{
                  fontSize: 'clamp(22px, 2.8vw, 42px)',
                  fontWeight: 600,
                  letterSpacing: '0.18em',
                  color: 'var(--on-surface)',
                  opacity: 0.94,
                  textShadow: '0 4px 20px rgba(0, 0, 0, 0.6)',
                }}
              >
                {countdown.celebration_subtitle}
              </div>
            )}
          </div>
        ) : isFinalTen ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 12,
            }}
          >
            {countdown.title && (
              <div
                style={{
                  fontSize: 'clamp(20px, 2.4vw, 34px)',
                  fontWeight: 700,
                  letterSpacing: '0.2em',
                  color: 'var(--on-surface-variant)',
                  textShadow: '0 4px 18px rgba(0, 0, 0, 0.55)',
                }}
              >
                {countdown.title}
              </div>
            )}
            <div
              key={formatted.totalSeconds}
              className="mono tnum champagne-text"
              style={{
                fontSize: 'clamp(170px, 28vw, 340px)',
                fontWeight: 900,
                lineHeight: 1,
                letterSpacing: '-0.04em',
                textShadow:
                  '0 0 60px color-mix(in srgb, var(--primary) 65%, transparent), 0 12px 48px rgba(0, 0, 0, 0.6)',
                animation: 'countdown-pulse-pop 0.58s cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              {formatted.totalSeconds}
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 18,
            }}
          >
            {statusBadgeText && (
              <div
                className="pill-badge"
                style={{
                  padding: '6px 18px',
                  fontSize: 13,
                  letterSpacing: '0.14em',
                  color: 'var(--primary)',
                  borderColor: 'color-mix(in srgb, var(--primary) 45%, transparent)',
                }}
              >
                {statusBadgeText}
              </div>
            )}

            {countdown.title && (
              <div
                style={{
                  fontSize: 'clamp(26px, 3.4vw, 48px)',
                  fontWeight: 800,
                  letterSpacing: '0.14em',
                  color: 'var(--on-surface)',
                  textShadow: '0 4px 24px rgba(0, 0, 0, 0.55)',
                }}
              >
                {countdown.title}
              </div>
            )}

            {formatted.days > 0 && (
              <div
                className="mono tnum"
                style={{
                  fontSize: 'clamp(20px, 2.5vw, 34px)',
                  fontWeight: 700,
                  letterSpacing: '0.12em',
                  color: 'var(--accent-gold)',
                }}
              >
                {formatted.days} 天
              </div>
            )}

            <div
              className="mono tnum champagne-text"
              style={{
                fontSize: 'clamp(76px, 13.5vw, 186px)',
                fontWeight: 900,
                lineHeight: 1.04,
                letterSpacing: '0.04em',
                textShadow:
                  '0 0 42px color-mix(in srgb, var(--primary) 42%, transparent), 0 10px 36px rgba(0, 0, 0, 0.55)',
              }}
            >
              {formatted.text}
            </div>

            {countdown.subtitle && (
              <div
                style={{
                  fontSize: 'clamp(16px, 1.8vw, 26px)',
                  fontWeight: 500,
                  letterSpacing: '0.16em',
                  color: 'var(--on-surface-variant)',
                  marginTop: 6,
                  textShadow: '0 2px 14px rgba(0, 0, 0, 0.5)',
                }}
              >
                {countdown.subtitle}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
