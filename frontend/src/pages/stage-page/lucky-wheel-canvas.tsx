import { useEffect, useRef } from 'react'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

interface LuckyWheelCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
}

const SLICE_COLORS = ['#b91c1c', '#d97706', '#1d4ed8', '#047857', '#7c3aed', '#be185d']

/**
 * 门店与单项奖互动使用的高性能 2D Canvas 幸运大转盘视图
 * @param props 候选池与最新中奖定格结果
 * @returns 2D 大转盘画布
 */
export function LuckyWheelCanvas({ participants, spotlightWinners }: LuckyWheelCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const slices = participants.slice(0, 12)
    const total = Math.max(6, slices.length)
    const radius = 210
    const cx = 240
    const cy = 240
    ctx.clearRect(0, 0, 480, 480)

    for (let i = 0; i < total; i += 1) {
      const startAngle = (i * 2 * Math.PI) / total
      const endAngle = ((i + 1) * 2 * Math.PI) / total
      ctx.beginPath()
      ctx.moveTo(cx, cy)
      ctx.arc(cx, cy, radius, startAngle, endAngle)
      ctx.closePath()
      ctx.fillStyle = SLICE_COLORS[i % SLICE_COLORS.length]
      ctx.fill()
      ctx.strokeStyle = '#f5b942'
      ctx.lineWidth = 2
      ctx.stroke()

      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(startAngle + Math.PI / total)
      ctx.fillStyle = '#ffffff'
      ctx.font = 'bold 16px sans-serif'
      ctx.textAlign = 'right'
      ctx.fillText(slices[i]?.display_name || `幸运席位 ${i + 1}`, radius - 20, 6)
      ctx.restore()
    }
  }, [participants])

  const latestWinner = spotlightWinners[0]

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', paddingTop: 32 }}>
      <canvas ref={canvasRef} width={480} height={480} />
      {latestWinner && (
        <div
          style={{
            marginTop: 20,
            padding: '16px 36px',
            borderRadius: 16,
            background: 'var(--bg-panel)',
            border: '2px solid var(--accent-gold)',
            fontSize: 26,
            fontWeight: 800,
          }}
        >
          幸运得主：{latestWinner.display_name}（{latestWinner.lucky_number} · {latestWinner.prize_name}）
        </div>
      )}
    </div>
  )
}
