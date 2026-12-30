import { useCallback, useEffect, useMemo, useRef } from 'react'
import gsap from 'gsap'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'
import { resolveCanvasThemePalette, type ThemeSkin } from '../../utils/theme-skin'

interface LuckyWheelCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
  themeSkin?: ThemeSkin
  customPrimaryColor?: string | null
}

interface WheelSliceItem {
  key: string
  participantId?: number
  displayName: string
  isPrimaryWinner: boolean
}

const CANVAS_CSS_SIZE = 460
const MAX_WHEEL_SLICES = 12
const MIN_WHEEL_SLICES = 8
const TWO_PI = Math.PI * 2

/**
 * 构建转盘展示切片列表：
 * - 最多展示 12 个扇区；
 * - 当中奖结果返回时，确保本轮中奖者（尤其是 spotlightWinners[0]）必定位于当前切片列表中，
 *   其余槽位由前序候选人补齐，彻底杜绝指针指错人的公信力问题。
 * @param participants 候选参与者列表
 * @param spotlightWinners 本轮中奖名单
 * @returns 规范化的切片列表及首位中奖者所在索引
 */
function buildWheelSlices(
  participants: ParticipantPublic[],
  spotlightWinners: WinnerPublic[],
): { slices: WheelSliceItem[]; primaryWinnerIndex: number } {
  const baseParticipants = participants.slice(0, MAX_WHEEL_SLICES)
  const primaryWinner = spotlightWinners[0]

  if (!primaryWinner) {
    return {
      slices: baseParticipants.map((p) => ({
        key: `p-${p.id}`,
        participantId: p.id,
        displayName: p.display_name,
        isPrimaryWinner: false,
      })),
      primaryWinnerIndex: -1,
    }
  }

  // 若首位中奖者已在前 12 名切片内且本轮仅 1 人中奖，保持原有顺序减少视觉跳变
  const existingPrimaryIdx = baseParticipants.findIndex(
    (p) => p.id === primaryWinner.participant_id,
  )
  if (spotlightWinners.length === 1 && existingPrimaryIdx >= 0) {
    return {
      slices: baseParticipants.map((p, idx) => ({
        key: `p-${p.id}`,
        participantId: p.id,
        displayName: p.display_name,
        isPrimaryWinner: idx === existingPrimaryIdx,
      })),
      primaryWinnerIndex: existingPrimaryIdx,
    }
  }

  // 优先纳入本轮中奖者（最多 12 人），其余名额由候选人顺序补齐
  const includedIds = new Set<number>()
  const slices: WheelSliceItem[] = []

  for (const winner of spotlightWinners) {
    if (slices.length >= MAX_WHEEL_SLICES) break
    if (includedIds.has(winner.participant_id)) continue
    includedIds.add(winner.participant_id)
    slices.push({
      key: `w-${winner.participant_id}`,
      participantId: winner.participant_id,
      displayName: winner.display_name,
      isPrimaryWinner: winner.participant_id === primaryWinner.participant_id,
    })
  }

  for (const person of participants) {
    if (slices.length >= MAX_WHEEL_SLICES) break
    if (includedIds.has(person.id)) continue
    includedIds.add(person.id)
    slices.push({
      key: `p-${person.id}`,
      participantId: person.id,
      displayName: person.display_name,
      isPrimaryWinner: false,
    })
  }

  const primaryWinnerIndex = slices.findIndex(
    (item) => item.participantId === primaryWinner.participant_id,
  )
  return { slices, primaryWinnerIndex }
}

/**
 * 精密大转盘（支持 2x Retina 清晰绘制、皮肤/自定义主色全链路同步、GSAP 物理阻尼精准对齐中奖者）
 * @param props 候选池、最新中奖定格结果与主题配置
 * @returns 2D 高清大转盘画布与中奖结果展示区
 */
export function LuckyWheelCanvas({
  participants,
  spotlightWinners,
  themeSkin,
  customPrimaryColor,
}: LuckyWheelCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const angleRef = useRef<{ value: number }>({ value: 0 })

  const { slices, primaryWinnerIndex } = useMemo(
    () => buildWheelSlices(participants, spotlightWinners),
    [participants, spotlightWinners],
  )
  const totalSlices = Math.max(MIN_WHEEL_SLICES, slices.length)

  const drawWheel = useCallback(
    (angle: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      const palette = resolveCanvasThemePalette(containerRef.current)
      const sliceColors = [palette.surfaceContainer, palette.surfaceHigh]

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      if (canvas.width !== CANVAS_CSS_SIZE * dpr) {
        canvas.width = CANVAS_CSS_SIZE * dpr
        canvas.height = CANVAS_CSS_SIZE * dpr
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, CANVAS_CSS_SIZE, CANVAS_CSS_SIZE)

      const cx = CANVAS_CSS_SIZE / 2
      const cy = CANVAS_CSS_SIZE / 2
      const radius = 200

      ctx.save()
      ctx.translate(cx, cy)

      // 外圈主题精密光环
      ctx.beginPath()
      ctx.arc(0, 0, radius + 10, 0, TWO_PI)
      ctx.strokeStyle = palette.primary
      ctx.globalAlpha = 0.6
      ctx.lineWidth = 2.2
      ctx.stroke()
      ctx.globalAlpha = 1

      ctx.rotate(angle)
      const step = TWO_PI / totalSlices
      for (let i = 0; i < totalSlices; i += 1) {
        const start = i * step
        const end = (i + 1) * step
        const slice = slices[i]
        const highlightWinner = Boolean(slice?.isPrimaryWinner)

        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, radius, start, end)
        ctx.closePath()
        ctx.fillStyle = highlightWinner ? palette.surfaceHighest : sliceColors[i % sliceColors.length]
        ctx.fill()
        ctx.strokeStyle = highlightWinner ? palette.primary : palette.borderSubtle
        ctx.lineWidth = highlightWinner ? 2 : 1.2
        ctx.stroke()

        ctx.save()
        ctx.rotate(start + step / 2)
        ctx.fillStyle = highlightWinner
          ? palette.primary
          : i % 2 === 0
            ? palette.onSurface
            : palette.accentGold
        ctx.font = highlightWinner
          ? '700 16px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
          : '600 15px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
        ctx.textAlign = 'right'
        const text = (slice?.displayName || `幸运席位 ${i + 1}`).slice(0, 7)
        ctx.fillText(text, radius - 22, 5, radius - 64)
        ctx.restore()
      }

      // 中心金属轴心
      ctx.beginPath()
      ctx.arc(0, 0, 36, 0, TWO_PI)
      ctx.fillStyle = palette.surface
      ctx.fill()
      ctx.strokeStyle = palette.primary
      ctx.lineWidth = 2.5
      ctx.stroke()
      ctx.fillStyle = palette.accentGold
      ctx.font = '700 14px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText('抽奖', 0, 5)
      ctx.restore()
    },
    [slices, totalSlices],
  )

  useEffect(() => {
    drawWheel(angleRef.current.value)
  }, [drawWheel, themeSkin, customPrimaryColor])

  // NOTE: 每当收到新中奖记录时由 GSAP 驱动物理阻尼惯性旋转，并精准停在 12 点钟方向指针指向 spotlightWinners[0] 的扇区中心
  useEffect(() => {
    if (spotlightWinners.length === 0 || primaryWinnerIndex < 0) return undefined

    const step = TWO_PI / totalSlices
    const targetSectorCenter = primaryWinnerIndex * step + step / 2
    // 12 点钟指针在 Canvas 坐标系中位于 -PI / 2，要求 (targetAngle + targetSectorCenter) ≡ -PI / 2 (mod 2PI)
    const desiredMod = (((-Math.PI / 2 - targetSectorCenter) % TWO_PI) + TWO_PI) % TWO_PI
    const currentAngle = angleRef.current.value
    const currentMod = ((currentAngle % TWO_PI) + TWO_PI) % TWO_PI
    const deltaMod = (desiredMod - currentMod + TWO_PI) % TWO_PI
    const targetAngle = currentAngle + TWO_PI * 4 + deltaMod

    const tween = gsap.to(angleRef.current, {
      value: targetAngle,
      duration: 3.2,
      ease: 'power4.out',
      onUpdate: () => drawWheel(angleRef.current.value),
    })
    return () => {
      tween.kill()
    }
  }, [spotlightWinners, primaryWinnerIndex, totalSlices, drawWheel])

  const latestWinner = spotlightWinners[0]
  const hasMultipleWinners = spotlightWinners.length > 1

  return (
    <div
      ref={containerRef}
      style={{
        height: 'calc(100vh - 82px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 20,
        padding: '0 24px 64px',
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
            filter: 'drop-shadow(0 0 10px var(--primary))',
          }}
        >
          <polygon
            points="14,24 2,2 26,2"
            fill="var(--primary)"
            stroke="var(--on-primary)"
            strokeWidth="1.5"
          />
        </svg>
        <canvas
          ref={canvasRef}
          style={{ width: CANVAS_CSS_SIZE, height: CANVAS_CSS_SIZE, display: 'block' }}
        />
      </div>

      {latestWinner && !hasMultipleWinners && (
        <div
          className="velvet-rim-card"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 14,
            padding: '12px 32px 12px 14px',
            borderRadius: 999,
            fontSize: 24,
            fontWeight: 800,
            borderColor: 'var(--border-subtle)',
          }}
        >
          <ParticipantAvatar
            displayName={latestWinner.display_name}
            avatarUrl={latestWinner.avatar_url}
            seed={`${latestWinner.lucky_number}-${latestWinner.display_name}`}
            size={50}
            ringColor="var(--accent-gold)"
            ringWidth={2.5}
            glow
          />
          <span style={{ color: 'var(--primary)' }}>{latestWinner.prize_name}</span>
          <span>{latestWinner.display_name}</span>
          <span className="mono" style={{ color: 'var(--secondary)', fontSize: 18 }}>
            {latestWinner.lucky_number}
          </span>
        </div>
      )}

      {latestWinner && hasMultipleWinners && (
        <div
          className="velvet-rim-card"
          style={{
            maxWidth: 960,
            width: '100%',
            padding: '16px 24px',
            borderRadius: 20,
            borderColor: 'var(--border-subtle)',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 15, fontWeight: 700, marginBottom: 12 }}>
            <span style={{ color: 'var(--primary)' }}>{latestWinner.prize_name}</span>
            <span style={{ color: 'var(--on-surface-variant)', marginLeft: 8 }}>
              本轮共揭晓 {spotlightWinners.length} 位幸运得主
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              gap: 10,
              maxHeight: 152,
              overflowY: 'auto',
            }}
          >
            {spotlightWinners.map((winner) => (
              <div
                key={winner.win_record_id}
                className="velvet-surface"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '6px 14px 6px 8px',
                  borderRadius: 999,
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <ParticipantAvatar
                  displayName={winner.display_name}
                  avatarUrl={winner.avatar_url}
                  seed={`${winner.lucky_number}-${winner.display_name}`}
                  size={30}
                  ringColor="var(--accent-gold)"
                  ringWidth={2}
                />
                <strong style={{ fontSize: 17 }}>{winner.display_name}</strong>
                <span className="mono" style={{ fontSize: 13, color: 'var(--primary)' }}>
                  {winner.lucky_number}
                </span>
                {winner.group_name && (
                  <span style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                    {winner.group_name}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
