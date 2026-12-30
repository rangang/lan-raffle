import { useEffect, useMemo, useRef, useState } from 'react'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'
import {
  type CanvasThemePalette,
  resolveCanvasThemePalette,
  type ThemeSkin,
} from '../../utils/theme-skin'
import { WinnerRevealOverlay } from './winner-reveal-overlay'

export const MARQUEE_DRAW_DURATION_SEC = 4.6

const MAX_GRID_SLOTS = 36

type MarqueeDrawPhase = 'idle' | 'spinning' | 'revealed'

interface MarqueeGridCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
  themeSkin?: ThemeSkin
  customPrimaryColor?: string | null
  onReveal?: () => void
}

interface GridCellItem {
  key: string
  luckyNumber: string
  displayName: string
  groupName: string
  avatarUrl?: string | null
  boosted: boolean
  isWinner: boolean
}

/**
 * 构建炫光跑马灯卡片矩阵（最多 36 格，开奖时确保所有本轮中奖者均出现在网格内）
 * @param participants 参与者列表
 * @param spotlightWinners 本轮中奖者列表
 * @returns 网格卡片列表及中奖格索引集合
 */
function buildGridCells(
  participants: ParticipantPublic[],
  spotlightWinners: WinnerPublic[],
): { cells: GridCellItem[]; winnerIndices: number[] } {
  const winnerLuckySet = new Set(spotlightWinners.map((w) => w.lucky_number))
  const participantByLucky = new Map(participants.map((p) => [p.lucky_number, p]))

  const baseSlice =
    participants.length <= MAX_GRID_SLOTS
      ? [...participants]
      : Array.from(
          { length: MAX_GRID_SLOTS },
          (_, i) => participants[Math.floor((i * participants.length) / MAX_GRID_SLOTS)],
        )

  const includedLucky = new Set(baseSlice.map((p) => p.lucky_number))
  let replaceCursor = baseSlice.length - 1

  for (const win of spotlightWinners) {
    if (includedLucky.has(win.lucky_number)) continue
    const matched = participantByLucky.get(win.lucky_number)
    const synthesized: ParticipantPublic = matched ?? {
      id: win.participant_id,
      lucky_number: win.lucky_number,
      display_name: win.display_name,
      group_name: win.group_name,
      masked_identifier: win.masked_identifier,
      avatar_url: win.avatar_url,
      camp: 'red',
      review_status: 'approved',
      weight_bonus: 1,
      is_online: true,
    }
    if (baseSlice.length < MAX_GRID_SLOTS) {
      baseSlice.push(synthesized)
      includedLucky.add(synthesized.lucky_number)
    } else {
      while (replaceCursor >= 0 && winnerLuckySet.has(baseSlice[replaceCursor].lucky_number)) {
        replaceCursor -= 1
      }
      if (replaceCursor >= 0) {
        includedLucky.delete(baseSlice[replaceCursor].lucky_number)
        baseSlice[replaceCursor] = synthesized
        includedLucky.add(synthesized.lucky_number)
        replaceCursor -= 1
      }
    }
  }

  if (baseSlice.length === 0) {
    return {
      cells: Array.from({ length: 12 }, (_, idx) => ({
        key: `empty-${idx}`,
        luckyNumber: `NO.${String(idx + 1).padStart(3, '0')}`,
        displayName: '虚位以待',
        groupName: '扫码入池',
        boosted: false,
        isWinner: false,
      })),
      winnerIndices: [],
    }
  }

  const cells: GridCellItem[] = baseSlice.map((person) => ({
    key: `cell-${person.id}-${person.lucky_number}`,
    luckyNumber: person.lucky_number,
    displayName: person.display_name,
    groupName: person.group_name,
    avatarUrl: person.avatar_url,
    boosted: person.weight_bonus > 1,
    isWinner: winnerLuckySet.has(person.lucky_number),
  }))

  const winnerIndices: number[] = []
  cells.forEach((cell, idx) => {
    if (cell.isWinner) winnerIndices.push(idx)
  })

  return { cells, winnerIndices }
}

/**
 * 炫光跑马灯矩阵舞台：
 * - 大屏自适应发光卡片墙，待机时自带柔和光波与鼠标悬停流光反馈
 * - 开奖时金色聚光框带 3 格残影拖尾高速跳跃，逐步减速锁死全部中奖卡片后礼花揭晓
 * @param props 参与者列表、中奖定格列表与主题配置
 * @returns 炫光跑马灯矩阵大屏组件
 */
export function MarqueeGridCanvas({
  participants,
  spotlightWinners,
  themeSkin,
  customPrimaryColor,
  onReveal,
}: MarqueeGridCanvasProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const onRevealRef = useRef<(() => void) | undefined>(onReveal)

  const [drawPhase, setDrawPhase] = useState<MarqueeDrawPhase>('idle')
  const [cursorTrail, setCursorTrail] = useState<number[]>([])
  const [lockedWinners, setLockedWinners] = useState<boolean>(false)
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)
  const [idlePulseIdx, setIdlePulseIdx] = useState<number>(0)
  const [themePalette, setThemePalette] = useState<CanvasThemePalette>(() =>
    resolveCanvasThemePalette(),
  )

  onRevealRef.current = onReveal

  const { cells, winnerIndices } = useMemo(
    () => buildGridCells(participants, spotlightWinners),
    [participants, spotlightWinners],
  )
  const winnerSig = useMemo(
    () => spotlightWinners.map((w) => w.win_record_id).join(','),
    [spotlightWinners],
  )

  useEffect(() => {
    setThemePalette(resolveCanvasThemePalette(rootRef.current))
  }, [themeSkin, customPrimaryColor])

  // 待机态轻柔光波巡游
  useEffect(() => {
    if (drawPhase !== 'idle' || cells.length === 0) return undefined
    const timer = window.setInterval(() => {
      setIdlePulseIdx((prev) => (prev + 1) % cells.length)
    }, 380)
    return () => {
      window.clearInterval(timer)
    }
  }, [drawPhase, cells.length])

  // NOTE: 开奖跑马灯变速追逐引擎：高速随机跳跃(55ms) → 尾段逐跳减速(320ms) → 锁死全部中奖卡片 → 揭晓礼花
  useEffect(() => {
    if (!winnerSig) {
      setDrawPhase('idle')
      setCursorTrail([])
      setLockedWinners(false)
      return undefined
    }

    setDrawPhase('spinning')
    setLockedWinners(false)

    let disposed = false
    let stepTimer = 0
    let revealTimer = 0
    const startMs = performance.now()
    const lockDurationMs = (MARQUEE_DRAW_DURATION_SEC - 0.7) * 1000
    const totalCount = Math.max(1, cells.length)
    const primaryTargetIdx = winnerIndices[0] ?? 0
    let currentIdx = Math.floor(Math.random() * totalCount)

    const tickStep = () => {
      if (disposed) return
      const elapsed = performance.now() - startMs
      const progress = Math.min(1, elapsed / lockDurationMs)

      if (progress >= 1) {
        setCursorTrail([primaryTargetIdx])
        setLockedWinners(true)
        revealTimer = window.setTimeout(() => {
          if (disposed) return
          setDrawPhase('revealed')
          onRevealRef.current?.()
        }, 700)
        return
      }

      // 随机挑一个与当前不同的格子跳跃，制造高能跑马灯感
      let nextIdx = Math.floor(Math.random() * totalCount)
      if (totalCount > 1 && nextIdx === currentIdx) {
        nextIdx = (currentIdx + 1) % totalCount
      }
      currentIdx = nextIdx
      setCursorTrail((prev) => [nextIdx, ...prev].slice(0, 4))

      // 前段快速 55ms → 中段 70ms → 尾段指数减速至 320ms
      let delayMs = 68
      if (progress < 0.25) {
        delayMs = 110 - (progress / 0.25) * 52
      } else if (progress > 0.62) {
        const slow = (progress - 0.62) / 0.38
        delayMs = 68 + slow * slow * 255
      }
      stepTimer = window.setTimeout(tickStep, delayMs)
    }

    tickStep()

    return () => {
      disposed = true
      window.clearTimeout(stepTimer)
      window.clearTimeout(revealTimer)
    }
  }, [winnerSig, cells.length, winnerIndices])

  const columnsCount =
    cells.length <= 12 ? 4 : cells.length <= 20 ? 5 : 6

  return (
    <div
      ref={rootRef}
      style={{
        position: 'relative',
        width: '100%',
        height: 'calc(100vh - 82px)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '68px 36px 86px',
        overflow: 'hidden',
      }}
    >
      <div
        style={{
          width: 'min(94vw, 1180px)',
          maxHeight: '100%',
          display: 'grid',
          gridTemplateColumns: `repeat(${columnsCount}, minmax(0, 1fr))`,
          gap: cells.length > 24 ? 10 : 14,
        }}
      >
        {cells.map((cell, idx) => {
          const trailPos = drawPhase === 'spinning' ? cursorTrail.indexOf(idx) : -1
          const isHead = trailPos === 0
          const isTail = trailPos > 0
          const isLockedHit = lockedWinners && cell.isWinner
          const isIdleGlow = drawPhase === 'idle' && idlePulseIdx === idx
          const isHovered = drawPhase === 'idle' && hoveredIdx === idx

          let borderColor = 'var(--outline-variant)'
          let boxShadow = 'none'
          let transform = 'scale(1)'
          let background = 'var(--surface-container)'

          if (isLockedHit) {
            borderColor = 'var(--accent-gold)'
            background = 'var(--surface-highest)'
            boxShadow =
              '0 0 28px color-mix(in srgb, var(--accent-gold) 65%, transparent), inset 0 0 18px color-mix(in srgb, var(--accent-gold) 30%, transparent)'
            transform = 'scale(1.06)'
          } else if (isHead) {
            borderColor = 'var(--primary)'
            background = 'var(--surface-highest)'
            boxShadow = '0 0 24px color-mix(in srgb, var(--primary) 62%, transparent)'
            transform = 'scale(1.05)'
          } else if (isTail) {
            const tailStrength = trailPos === 1 ? 0.45 : trailPos === 2 ? 0.28 : 0.16
            borderColor = `color-mix(in srgb, var(--primary) ${Math.round(tailStrength * 100)}%, var(--outline-variant))`
            boxShadow = `0 0 14px color-mix(in srgb, var(--primary) ${Math.round(tailStrength * 60)}%, transparent)`
          } else if (isHovered) {
            borderColor = 'var(--primary)'
            background = 'var(--surface-high)'
            boxShadow = '0 8px 22px rgba(0, 0, 0, 0.35)'
            transform = 'translateY(-3px) scale(1.03)'
          } else if (isIdleGlow) {
            borderColor = 'color-mix(in srgb, var(--accent-gold) 55%, var(--outline-variant))'
            boxShadow = '0 0 14px color-mix(in srgb, var(--accent-gold) 24%, transparent)'
          }

          return (
            <div
              key={cell.key}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx((prev) => (prev === idx ? null : prev))}
              style={{
                borderRadius: 14,
                padding: cells.length > 24 ? '12px 10px' : '16px 14px',
                border: `1.5px solid ${borderColor}`,
                background,
                boxShadow,
                transform,
                transition:
                  drawPhase === 'spinning'
                    ? 'transform 0.08s ease, border-color 0.08s ease, box-shadow 0.08s ease'
                    : 'transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease',
                textAlign: 'center',
                cursor: drawPhase === 'idle' ? 'pointer' : 'default',
                position: 'relative',
                zIndex: isLockedHit || isHead ? 5 : isHovered ? 3 : 1,
                opacity: lockedWinners && !cell.isWinner ? 0.36 : 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
              }}
            >
              <ParticipantAvatar
                displayName={cell.displayName}
                avatarUrl={cell.avatarUrl}
                seed={`${cell.luckyNumber}-${cell.displayName}`}
                size={cells.length > 24 ? 42 : 52}
                ringColor={
                  isLockedHit || cell.boosted
                    ? 'var(--accent-gold)'
                    : isHead
                      ? 'var(--primary)'
                      : 'var(--border-subtle)'
                }
                ringWidth={isLockedHit || isHead ? 2.5 : 2}
                glow={isLockedHit || isHead}
                style={{ marginBottom: 6 }}
              />
              <div
                className="mono"
                style={{
                  fontSize: 11,
                  color: isLockedHit || cell.boosted ? 'var(--accent-gold)' : 'var(--primary)',
                  marginBottom: 2,
                  letterSpacing: 0.5,
                }}
              >
                {cell.luckyNumber}
              </div>
              <div
                style={{
                  width: '100%',
                  fontSize: cells.length > 24 ? 16 : 19,
                  fontWeight: 700,
                  color: 'var(--on-surface)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {cell.displayName}
              </div>
              <div
                style={{
                  width: '100%',
                  fontSize: 11,
                  color: 'var(--on-surface-variant)',
                  marginTop: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {cell.groupName || '盛典嘉宾'}
              </div>
            </div>
          )
        })}
      </div>

      {/* 开奖蓄力底部提示 */}
      {drawPhase === 'spinning' && spotlightWinners.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 24,
            transform: 'translateX(-50%)',
            zIndex: 18,
            pointerEvents: 'none',
          }}
        >
          <div
            className="velvet-rim-card"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 12,
              padding: '8px 24px',
              borderRadius: 999,
              borderColor: lockedWinners ? 'var(--accent-gold)' : 'var(--primary)',
            }}
          >
            <span
              style={{
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 1.5,
                color: lockedWinners ? 'var(--accent-gold)' : 'var(--primary)',
              }}
            >
              {lockedWinners ? '已锁定幸运得主' : '聚光巡游锁定中'} · {spotlightWinners[0]?.prize_name}
            </span>
          </div>
        </div>
      )}

      {/* 中奖仪式礼花浮层 */}
      {drawPhase === 'revealed' && (
        <WinnerRevealOverlay winners={spotlightWinners} palette={themePalette} />
      )}
    </div>
  )
}
