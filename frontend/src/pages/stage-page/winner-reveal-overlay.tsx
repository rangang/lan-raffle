import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { WinnerPublic } from '../../types/domain'
import type { CanvasThemePalette } from '../../utils/theme-skin'

interface WinnerRevealOverlayProps {
  winners: WinnerPublic[]
  palette: CanvasThemePalette
}

/**
 * 电影级丝绒中奖仪式浮层（3D 系列、霓虹老虎机、炫光跑马灯等舞台模式共用）：
 * - GSAP 驱动中奖铭牌错峰弹性入场
 * - 独立 2D Canvas 绽放跟随当前皮肤与自定义主色的礼花粒子
 * @param props 中奖者名单与当前主题调色板
 * @returns 全屏中奖揭晓浮层
 */
export function WinnerRevealOverlay({ winners, palette }: WinnerRevealOverlayProps) {
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const confettiRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    if (winners.length === 0) return undefined

    let cardsTween: gsap.core.Tween | null = null
    const overlayEl = overlayRef.current
    if (overlayEl) {
      const cards = overlayEl.querySelectorAll('.winner-plaque-card')
      if (cards.length > 0) {
        cardsTween = gsap.fromTo(
          cards,
          { opacity: 0, y: 36, scale: 0.88 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.65,
            stagger: 0.09,
            ease: 'back.out(1.4)',
          },
        )
      }
    }

    const canvas = confettiRef.current
    const ctx = canvas?.getContext('2d') ?? null
    let rafId = 0

    if (canvas && ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = canvas.clientWidth || window.innerWidth
      const height = canvas.clientHeight || window.innerHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const colors = [palette.primary, palette.accentGold, palette.onSurface, palette.danger]
      const sparks = Array.from({ length: 84 }, () => {
        const angle = Math.random() * Math.PI * 2
        const speed = 2.4 + Math.random() * 6.8
        return {
          x: width / 2,
          y: height * 0.44,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2.8,
          size: 2.5 + Math.random() * 4.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 1,
        }
      })

      const tickConfetti = () => {
        ctx.clearRect(0, 0, width, height)
        let alive = false
        for (const spark of sparks) {
          spark.x += spark.vx
          spark.y += spark.vy
          spark.vy += 0.12
          spark.vx *= 0.985
          spark.alpha -= 0.011
          if (spark.alpha > 0.02) {
            alive = true
            ctx.save()
            ctx.globalAlpha = spark.alpha
            ctx.fillStyle = spark.color
            ctx.beginPath()
            ctx.arc(spark.x, spark.y, spark.size, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
        if (alive) {
          rafId = window.requestAnimationFrame(tickConfetti)
        }
      }
      rafId = window.requestAnimationFrame(tickConfetti)
    }

    return () => {
      cardsTween?.kill()
      if (rafId) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [winners, palette])

  if (winners.length === 0) return null

  return (
    <div
      ref={overlayRef}
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 24,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        background:
          'radial-gradient(circle at 50% 42%, var(--surface-glass) 0%, var(--surface-glass-deep) 72%)',
        backdropFilter: 'blur(14px)',
        padding: 32,
      }}
    >
      <canvas
        ref={confettiRef}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          pointerEvents: 'none',
        }}
      />

      {winners[0]?.prize_image_url && (
        <img
          src={winners[0].prize_image_url}
          alt={winners[0].prize_name}
          style={{
            position: 'relative',
            zIndex: 2,
            maxHeight: 120,
            maxWidth: 260,
            borderRadius: 14,
            objectFit: 'contain',
            border: '1.5px solid var(--border-subtle)',
            boxShadow: '0 8px 28px color-mix(in srgb, var(--primary) 24%, transparent)',
            background: 'var(--surface-glass-deep)',
            marginBottom: 14,
          }}
        />
      )}
      <h2
        className="champagne-text"
        style={{
          position: 'relative',
          zIndex: 2,
          fontSize: 38,
          fontWeight: 800,
          letterSpacing: 2,
          marginBottom: 28,
        }}
      >
        {winners[0]?.prize_name}
        {winners[0]?.reward_desc ? ` · ${winners[0].reward_desc}` : ''}
      </h2>

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          display: 'flex',
          flexWrap: 'wrap',
          gap: winners.length > 8 ? 14 : 22,
          justifyContent: 'center',
          alignContent: 'flex-start',
          maxWidth: 1120,
          maxHeight: '72vh',
          overflowY: 'auto',
          padding: '6px 12px',
          marginBottom: 24,
        }}
      >
        {winners.map((win) => (
          <div
            key={win.win_record_id}
            className="winner-plaque-card velvet-rim-card"
            style={{
              minWidth: winners.length > 8 ? 208 : 268,
              padding: winners.length > 8 ? '18px 20px' : '26px 30px',
              borderRadius: 20,
              textAlign: 'center',
              borderColor: 'var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <ParticipantAvatar
              displayName={win.display_name}
              avatarUrl={win.avatar_url}
              seed={`${win.lucky_number}-${win.display_name}`}
              size={winners.length > 8 ? 60 : 88}
              ringColor="var(--accent-gold)"
              ringWidth={3}
              glow
              style={{ marginBottom: 12 }}
            />
            <div
              className="mono"
              style={{
                display: 'inline-block',
                padding: '3px 12px',
                borderRadius: 999,
                background: 'var(--secondary-container)',
                color: 'var(--on-secondary-container)',
                fontSize: 12,
                marginBottom: 8,
              }}
            >
              {win.lucky_number}
            </div>
            <div
              style={{
                fontSize: winners.length > 8 ? 26 : 36,
                fontWeight: 800,
                marginBottom: 6,
                letterSpacing: 1,
              }}
            >
              {win.display_name}
            </div>
            <div style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
              {win.group_name} {win.masked_identifier ? `· ${win.masked_identifier}` : ''}
            </div>
          </div>
        ))}
      </div>

      <div
        style={{
          position: 'relative',
          zIndex: 2,
          fontSize: 13,
          color: 'var(--on-surface-variant)',
        }}
      >
        核销码已推送至中奖者手机
      </div>
    </div>
  )
}
