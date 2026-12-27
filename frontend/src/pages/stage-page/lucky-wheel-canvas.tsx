import { useEffect, useRef } from 'react'
import gsap from 'gsap'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

interface LuckyWheelCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
}

const CANVAS_CSS_SIZE = 460
const VELVET_SLICES = ['#260f16', '#33151e']

/**
 * 绛红丝绒 + 玫瑰香槟精密大转盘（支持 2x Retina 清晰绘制与 GSAP 物理阻尼旋转）
 * @param props 候选池与最新中奖定格结果
 * @returns 2D 高清大转盘画布
 */
export function LuckyWheelCanvas({ participants, spotlightWinners }: LuckyWheelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const angleRef = useRef<{ value: number }>({ value: 0 })

  const drawWheel = (angle: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    if (canvas.width !== CANVAS_CSS_SIZE * dpr) {
      canvas.width = CANVAS_CSS_SIZE * dpr
      canvas.height = CANVAS_CSS_SIZE * dpr
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, CANVAS_CSS_SIZE, CANVAS_CSS_SIZE)

    const slices = participants.slice(0, 12)
    const total = Math.max(8, slices.length)
    const cx = CANVAS_CSS_SIZE / 2
    const cy = CANVAS_CSS_SIZE / 2
    const radius = 200

    ctx.save()
    ctx.translate(cx, cy)

    // 外圈玫瑰香槟精密光环
    ctx.beginPath()
    ctx.arc(0, 0, radius + 10, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(243, 198, 182, 0.55)'
    ctx.lineWidth = 2
    ctx.stroke()

    ctx.rotate(angle)
    const step = (Math.PI * 2) / total
    for (let i = 0; i < total; i += 1) {
      const start = i * step
      const end = (i + 1) * step
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.arc(0, 0, radius, start, end)
      ctx.closePath()
      ctx.fillStyle = VELVET_SLICES[i % VELVET_SLICES.length]
      ctx.fill()
      ctx.strokeStyle = 'rgba(243, 198, 182, 0.28)'
      ctx.lineWidth = 1.2
      ctx.stroke()

      ctx.save()
      ctx.rotate(start + step / 2)
      ctx.fillStyle = i % 2 === 0 ? '#faf3f0' : '#f5d0a9'
      ctx.font = '600 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
      ctx.textAlign = 'right'
      const text = (slices[i]?.display_name || `幸运席位 ${i + 1}`).slice(0, 7)
      ctx.fillText(text, radius - 22, 5, radius - 64)
      ctx.restore()
    }

    // 中心金属玫瑰金轴心
    ctx.beginPath()
    ctx.arc(0, 0, 36, 0, Math.PI * 2)
    ctx.fillStyle = '#14070b'
    ctx.fill()
    ctx.strokeStyle = '#f3c6b6'
    ctx.lineWidth = 2.5
    ctx.stroke()
    ctx.fillStyle = '#f5d0a9'
    ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace'
    ctx.textAlign = 'center'
    ctx.fillText('DRAW', 0, 5)
    ctx.restore()
  }

  useEffect(() => {
    drawWheel(angleRef.current.value)
  }, [participants])

  // NOTE: 每当收到新中奖记录时由 GSAP 驱动物理阻尼惯性旋转
  useEffect(() => {
    if (spotlightWinners.length === 0) return undefined
    const target = angleRef.current.value + Math.PI * 8 + Math.random() * Math.PI * 2
    const tween = gsap.to(angleRef.current, {
      value: target,
      duration: 3.2,
      ease: 'power4.out',
      onUpdate: () => drawWheel(angleRef.current.value),
    })
    return () => {
      tween.kill()
    }
  }, [spotlightWinners])

  const latestWinner = spotlightWinners[0]

  return (
    <div
      style={{
        height: 'calc(100vh - 82px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 24,
      }}
    >
      <div style={{ position: 'relative' }}>
        <svg
          width="28"
          height="26"
          viewBox="0 0 28 26"
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: -12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 5,
            filter: 'drop-shadow(0 0 10px rgba(243, 198, 182, 0.7))',
          }}
        >
          <polygon points="14,24 2,2 26,2" fill="#f3c6b6" stroke="#2b0d12" strokeWidth="1.5" />
        </svg>
        <canvas
          ref={canvasRef}
          style={{ width: CANVAS_CSS_SIZE, height: CANVAS_CSS_SIZE, display: 'block' }}
        />
      </div>

      {latestWinner && (
        <div
          className="velvet-rim-card"
          style={{
            padding: '16px 38px',
            borderRadius: 999,
            fontSize: 24,
            fontWeight: 800,
            borderColor: 'rgba(243, 198, 182, 0.6)',
          }}
        >
          <span style={{ color: 'var(--primary)', marginRight: 10 }}>{latestWinner.prize_name}</span>
          <span>{latestWinner.display_name}</span>
          <span className="mono" style={{ color: 'var(--secondary)', marginLeft: 12, fontSize: 18 }}>
            {latestWinner.lucky_number}
          </span>
        </div>
      )}
    </div>
  )
}
