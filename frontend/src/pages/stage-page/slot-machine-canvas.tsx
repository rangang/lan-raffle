import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'
import {
  type CanvasThemePalette,
  resolveCanvasThemePalette,
  type ThemeSkin,
} from '../../utils/theme-skin'
import { WinnerRevealOverlay } from './winner-reveal-overlay'

export const SLOT_DRAW_DURATION_SEC = 4.4

const ITEM_HEIGHT = 96
const VISIBLE_ROWS = 3
const STRIP_LENGTH = 34
const BULB_COUNT = 16

type SlotDrawPhase = 'idle' | 'spinning' | 'revealed'

interface SlotMachineCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
  themeSkin?: ThemeSkin
  customPrimaryColor?: string | null
  onReveal?: () => void
}

interface ReelNameItem {
  displayName: string
  seed: string
  avatarUrl?: string | null
}

interface ReelTracks {
  numbers: string[]
  names: ReelNameItem[]
  groups: string[]
}

/**
 * 构建三列老虎机滚筒的展示条带，并在倒数第 2 格锁定真实中奖者信息
 * @param participants 参与者列表
 * @param winner 首位中奖者（待机时为空）
 * @returns 三列滚筒数据数组
 */
function buildReelTracks(
  participants: ParticipantPublic[],
  winner: WinnerPublic | undefined,
): ReelTracks {
  const fallbackPool =
    participants.length > 0
      ? participants
      : [
          {
            id: 0,
            lucky_number: 'NO.001',
            display_name: '虚位以待',
            group_name: '盛典奖池',
            masked_identifier: '',
            avatar_url: null,
            camp: 'red' as const,
            review_status: 'approved' as const,
            weight_bonus: 1,
            is_online: true,
          },
        ]

  const numbers: string[] = []
  const names: ReelNameItem[] = []
  const groups: string[] = []

  for (let i = 0; i < STRIP_LENGTH; i += 1) {
    const sample = fallbackPool[Math.floor(Math.random() * fallbackPool.length)]
    const luckyNumber = sample.lucky_number || 'NO.000'
    const displayName = sample.display_name || '幸运观众'
    numbers.push(luckyNumber)
    names.push({
      displayName,
      seed: `${luckyNumber}-${displayName}`,
      avatarUrl: sample.avatar_url,
    })
    groups.push(sample.group_name || '盛典嘉宾')
  }

  // NOTE: 窗口显示 3 行，中线对齐 index = STRIP_LENGTH - 2，保证上下均有邻近候选项营造真实机械滚筒景深
  const targetIdx = STRIP_LENGTH - 2
  if (winner) {
    const luckyNumber = winner.lucky_number || 'LUCKY'
    numbers[targetIdx] = luckyNumber
    names[targetIdx] = {
      displayName: winner.display_name,
      seed: `${luckyNumber}-${winner.display_name}`,
      avatarUrl: winner.avatar_url,
    }
    groups[targetIdx] = winner.group_name || '幸运得主'
  }

  return { numbers, names, groups }
}

/**
 * 霓虹奢华老虎机抽奖舞台：
 * - 三列纵深滚筒（幸运编号 / 中奖姓名 / 所属分组）配激光瞄准线与呼吸跑马灯珠
 * - 待机缓慢巡航，开奖后左列 → 右列 → 中列姓名逐列减速“咔哒”定格，随后礼花揭晓全部中奖名单
 * @param props 参与者列表、中奖名单与主题皮肤配置
 * @returns 霓虹老虎机大屏组件
 */
export function SlotMachineCanvas({
  participants,
  spotlightWinners,
  themeSkin,
  customPrimaryColor,
  onReveal,
}: SlotMachineCanvasProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const reel0Ref = useRef<HTMLDivElement | null>(null)
  const reel1Ref = useRef<HTMLDivElement | null>(null)
  const reel2Ref = useRef<HTMLDivElement | null>(null)
  const leverRef = useRef<HTMLDivElement | null>(null)
  const onRevealRef = useRef<(() => void) | undefined>(onReveal)
  const participantsRef = useRef<ParticipantPublic[]>(participants)
  const spotlightWinnersRef = useRef<WinnerPublic[]>(spotlightWinners)

  const [drawPhase, setDrawPhase] = useState<SlotDrawPhase>('idle')
  const [lockedCols, setLockedCols] = useState<[boolean, boolean, boolean]>([false, false, false])
  const [bulbTick, setBulbTick] = useState<number>(0)
  const [tracks, setTracks] = useState<ReelTracks>(() => buildReelTracks(participants, undefined))
  const [themePalette, setThemePalette] = useState<CanvasThemePalette>(() =>
    resolveCanvasThemePalette(),
  )

  onRevealRef.current = onReveal
  participantsRef.current = participants
  spotlightWinnersRef.current = spotlightWinners

  const winnerSig = useMemo(
    () => spotlightWinners.map((w) => w.win_record_id).join(','),
    [spotlightWinners],
  )

  useEffect(() => {
    setThemePalette(resolveCanvasThemePalette(rootRef.current))
  }, [themeSkin, customPrimaryColor])

  // 顶部与底部装饰灯珠律动（开奖期间加速闪烁）
  useEffect(() => {
    const intervalMs = drawPhase === 'spinning' ? 110 : 480
    const timer = window.setInterval(() => {
      setBulbTick((prev) => (prev + 1) % BULB_COUNT)
    }, intervalMs)
    return () => {
      window.clearInterval(timer)
    }
  }, [drawPhase])

  // 待机态参与人数变化时刷新展示条带，并驱动三列缓慢错速巡航
  useEffect(() => {
    if (winnerSig) return undefined
    setTracks(buildReelTracks(participants, undefined))
    setDrawPhase('idle')
    setLockedCols([false, false, false])

    const els = [reel0Ref.current, reel1Ref.current, reel2Ref.current]
    const tweens: gsap.core.Tween[] = []
    const travel = (STRIP_LENGTH - VISIBLE_ROWS - 2) * ITEM_HEIGHT

    els.forEach((el, idx) => {
      if (!el) return
      gsap.set(el, { y: 0 })
      tweens.push(
        gsap.to(el, {
          y: -travel,
          duration: 24 + idx * 5,
          ease: 'none',
          repeat: -1,
        }),
      )
    })

    return () => {
      tweens.forEach((tw) => tw.kill())
    }
  }, [participants, winnerSig])

  // NOTE: 开奖演出：拉杆下压回弹 → 三列高速滚动 → 左列(编号) → 右列(分组) → 中列(姓名) 逐列弹性定格 → 礼花揭晓
  useEffect(() => {
    if (!winnerSig) return undefined

    const winners = spotlightWinnersRef.current
    const primaryWinner = winners[0]
    if (!primaryWinner) return undefined

    setTracks(buildReelTracks(participantsRef.current, primaryWinner))
    setDrawPhase('spinning')
    setLockedCols([false, false, false])

    // 停靠位置：使 index = STRIP_LENGTH - 2 居中落在 3 行视口正中央
    const finalY = -(STRIP_LENGTH - 3) * ITEM_HEIGHT
    const tl = gsap.timeline({
      onComplete: () => {
        setDrawPhase('revealed')
        onRevealRef.current?.()
      },
    })

    if (leverRef.current) {
      tl.fromTo(
        leverRef.current,
        { rotation: 0 },
        { rotation: 34, duration: 0.22, ease: 'power2.in' },
        0,
      ).to(leverRef.current, { rotation: 0, duration: 0.45, ease: 'elastic.out(1, 0.5)' }, 0.24)
    }

    const reelConfigs = [
      { el: reel0Ref.current, colIdx: 0, duration: 2.35 },
      { el: reel2Ref.current, colIdx: 2, duration: 3.15 },
      { el: reel1Ref.current, colIdx: 1, duration: 3.95 },
    ]

    reelConfigs.forEach(({ el, colIdx, duration }) => {
      if (!el) return
      gsap.set(el, { y: 0 })
      tl.to(
        el,
        {
          y: finalY,
          duration,
          ease: 'power4.out',
          onComplete: () => {
            setLockedCols((prev) => {
              const next: [boolean, boolean, boolean] = [...prev]
              next[colIdx] = true
              return next
            })
          },
        },
        0.08,
      )
    })

    // 定格后保留 0.45s 供现场看清三列锁定瞬间，再正式展开礼花浮层
    tl.to({}, { duration: Math.max(0.2, SLOT_DRAW_DURATION_SEC - 4.03) })

    return () => {
      tl.kill()
    }
  }, [winnerSig])

  const columns = [
    { label: '幸运编号', items: tracks.numbers, ref: reel0Ref, flex: 1, mono: true, colIdx: 0 },
    { label: '幸运得主', items: tracks.names, ref: reel1Ref, flex: 1.55, mono: false, colIdx: 1 },
    { label: '所属分组', items: tracks.groups, ref: reel2Ref, flex: 1, mono: false, colIdx: 2 },
  ]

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
        padding: '24px 36px 84px',
        overflow: 'hidden',
      }}
    >
      {/* 舞台中心柔光背板 */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          width: 760,
          height: 360,
          borderRadius: '50%',
          background:
            'radial-gradient(circle, color-mix(in srgb, var(--primary) 24%, transparent) 0%, transparent 70%)',
          filter: 'blur(36px)',
          pointerEvents: 'none',
        }}
      />

      {/* 老虎机主体外壳 + 右侧拉杆 */}
      <div
        style={{
          position: 'relative',
          zIndex: 4,
          display: 'flex',
          alignItems: 'center',
          width: 'min(92vw, 960px)',
        }}
      >
        <div
          className="velvet-rim-card"
          style={{
            flex: 1,
            borderRadius: 28,
            padding: '22px 26px 26px',
            borderWidth: 2,
            borderColor:
              drawPhase === 'spinning' ? 'var(--primary)' : 'var(--border-subtle)',
            boxShadow:
              drawPhase === 'spinning'
                ? '0 24px 64px rgba(0, 0, 0, 0.58), 0 0 42px color-mix(in srgb, var(--primary) 34%, transparent)'
                : '0 20px 54px rgba(0, 0, 0, 0.52)',
            transition: 'border-color 0.35s ease, box-shadow 0.35s ease',
          }}
        >
          {/* 顶部霓虹跑马灯珠 */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 10px 16px',
            }}
          >
            {Array.from({ length: BULB_COUNT }, (_, idx) => {
              const lit = (idx + bulbTick) % 2 === 0
              return (
                <span
                  key={idx}
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: lit ? 'var(--accent-gold)' : 'var(--outline-variant)',
                    boxShadow: lit ? '0 0 12px var(--accent-gold)' : 'none',
                    transition: 'background 0.12s ease, box-shadow 0.12s ease',
                  }}
                />
              )
            })}
          </div>

          {/* 列标题栏 */}
          <div style={{ display: 'flex', gap: 16, marginBottom: 10 }}>
            {columns.map((col) => (
              <div
                key={col.label}
                style={{
                  flex: col.flex,
                  textAlign: 'center',
                  fontSize: 12,
                  fontWeight: 700,
                  letterSpacing: 2,
                  color: lockedCols[col.colIdx]
                    ? 'var(--accent-gold)'
                    : 'var(--on-surface-variant)',
                  transition: 'color 0.25s ease',
                }}
              >
                {col.label}
                {lockedCols[col.colIdx] ? ' · 已锁定' : ''}
              </div>
            ))}
          </div>

          {/* 三列滚筒视口 */}
          <div
            style={{
              position: 'relative',
              display: 'flex',
              gap: 16,
              padding: '10px 12px',
              borderRadius: 20,
              background: 'rgba(8, 5, 10, 0.72)',
              border: '1px solid var(--outline-variant)',
            }}
          >
            {/* 中央激光瞄准框 */}
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: 6,
                right: 6,
                top: '50%',
                height: ITEM_HEIGHT,
                transform: 'translateY(-50%)',
                borderRadius: 14,
                border: '2px solid var(--primary)',
                background:
                  'linear-gradient(90deg, color-mix(in srgb, var(--primary) 16%, transparent), color-mix(in srgb, var(--accent-gold) 12%, transparent), color-mix(in srgb, var(--primary) 16%, transparent))',
                boxShadow:
                  'inset 0 0 24px color-mix(in srgb, var(--primary) 18%, transparent), 0 0 20px color-mix(in srgb, var(--primary) 28%, transparent)',
                pointerEvents: 'none',
                zIndex: 6,
              }}
            />

            {columns.map((col) => (
              <div
                key={col.label}
                style={{
                  flex: col.flex,
                  height: ITEM_HEIGHT * VISIBLE_ROWS,
                  overflow: 'hidden',
                  borderRadius: 14,
                  background:
                    'linear-gradient(180deg, rgba(12, 8, 16, 0.92) 0%, var(--surface-container) 50%, rgba(12, 8, 16, 0.92) 100%)',
                  border: `1px solid ${lockedCols[col.colIdx] ? 'var(--accent-gold)' : 'var(--outline-variant)'}`,
                  position: 'relative',
                  transition: 'border-color 0.25s ease',
                }}
              >
                {/* 上下景深暗角遮罩 */}
                <div
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    inset: 0,
                    background:
                      'linear-gradient(180deg, rgba(6, 4, 8, 0.85) 0%, transparent 32%, transparent 68%, rgba(6, 4, 8, 0.85) 100%)',
                    pointerEvents: 'none',
                    zIndex: 4,
                  }}
                />
                <div ref={col.ref} style={{ willChange: 'transform' }}>
                  {col.colIdx === 1
                    ? tracks.names.map((item, itemIdx) => (
                        <div
                          key={`${col.label}-${itemIdx}`}
                          style={{
                            height: ITEM_HEIGHT,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: 14,
                            padding: '0 14px',
                            fontSize: 34,
                            fontWeight: 800,
                            letterSpacing: 1.5,
                            color: 'var(--on-surface)',
                          }}
                        >
                          <ParticipantAvatar
                            displayName={item.displayName}
                            avatarUrl={item.avatarUrl}
                            seed={item.seed}
                            size={54}
                            ringColor={lockedCols[1] ? 'var(--accent-gold)' : 'var(--primary)'}
                            ringWidth={2.5}
                            glow={lockedCols[1]}
                          />
                          <span
                            style={{
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {item.displayName}
                          </span>
                        </div>
                      ))
                    : (col.items as string[]).map((text, itemIdx) => (
                        <div
                          key={`${col.label}-${itemIdx}`}
                          className={col.mono ? 'mono' : undefined}
                          style={{
                            height: ITEM_HEIGHT,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '0 14px',
                            fontSize: col.colIdx === 0 ? 28 : 24,
                            fontWeight: 700,
                            letterSpacing: 1,
                            color: col.colIdx === 0 ? 'var(--accent-gold)' : 'var(--primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {text}
                        </div>
                      ))}
                </div>
              </div>
            ))}
          </div>

          {/* 底部状态指示条 */}
          <div
            style={{
              marginTop: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '0 10px',
              fontSize: 12,
              color: 'var(--on-surface-variant)',
            }}
          >
            <span>
              {drawPhase === 'spinning'
                ? `正在高速抽取 · ${spotlightWinners[0]?.prize_name ?? ''}`
                : '准备就绪'}
            </span>
            <span className="mono" style={{ color: 'var(--accent-gold)' }}>
              {drawPhase === 'spinning' && spotlightWinners.length > 1
                ? `本轮共 ${spotlightWinners.length} 位中奖`
                : `奖池 ${participants.length} 人`}
            </span>
          </div>
        </div>

        {/* 右侧机械拉杆装饰 */}
        <div
          aria-hidden="true"
          style={{
            width: 34,
            height: 150,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            marginLeft: 2,
          }}
        >
          <div
            ref={leverRef}
            style={{
              transformOrigin: 'left bottom',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                width: 26,
                height: 26,
                borderRadius: '50%',
                background: 'radial-gradient(circle at 35% 35%, var(--accent-gold), var(--primary))',
                boxShadow: '0 0 18px color-mix(in srgb, var(--primary) 55%, transparent)',
              }}
            />
            <div
              style={{
                width: 7,
                height: 82,
                borderRadius: 4,
                background: 'linear-gradient(180deg, var(--accent-gold), var(--outline-variant))',
                marginTop: -2,
              }}
            />
          </div>
          <div
            style={{
              width: 18,
              height: 30,
              borderRadius: '0 10px 10px 0',
              background: 'var(--surface-highest)',
              border: '1px solid var(--border-subtle)',
              marginTop: -4,
            }}
          />
        </div>
      </div>

      {/* 中奖仪式礼花浮层 */}
      {drawPhase === 'revealed' && (
        <WinnerRevealOverlay winners={spotlightWinners} palette={themePalette} />
      )}
    </div>
  )
}
