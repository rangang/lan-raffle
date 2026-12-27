import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react'
import { BoltIcon, SendIcon } from '../../components/icons'
import type { CampType, CompactMobileSyncFrame } from '../../types/domain'

interface MobileGamePadProps {
  camp: CampType
  syncFrame: CompactMobileSyncFrame
  bagNotice: string
  onSendWs: (payload: Record<string, unknown>) => void
}

const OPTION_LABELS = ['A', 'B', 'C', 'D']
const TUG_BATCH_WINDOW_MS = 200
const GRAB_BAG_COOLDOWN_MS = 800

/**
 * 手机端现场互动游戏手柄（绛红丝绒视觉 + 无陀螺仪双模触控 + 200ms 拔河聚合 + 800ms 福袋冷却）
 * @param props 阵营、1Hz 同步帧与上行 WebSocket 回调
 * @returns 动态切换的游戏操控界面与底部常驻弹幕栏
 */
export function MobileGamePad({ camp, syncFrame, bagNotice, onSendWs }: MobileGamePadProps) {
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null)
  const [localCombo, setLocalCombo] = useState<number>(0)
  const [barrageInput, setBarrageInput] = useState<string>('')
  const [bagCooldown, setBagCooldown] = useState<boolean>(false)
  const pendingDeltaRef = useRef<number>(0)
  const touchStartXRef = useRef<number | null>(null)
  const bagCooldownTimerRef = useRef<number | null>(null)

  useEffect(() => {
    if (syncFrame.g !== 'survivor_quiz' || syncFrame.p !== 'answering') {
      setSelectedQuizIdx(null)
      return
    }
    setSelectedQuizIdx(null)
  }, [syncFrame.g, syncFrame.p, syncFrame.oc])

  useEffect(() => {
    setLocalCombo(0)
    pendingDeltaRef.current = 0
    touchStartXRef.current = null
  }, [syncFrame.g, syncFrame.p])

  useEffect(() => {
    if (syncFrame.g !== 'barrage_lucky_bag' || syncFrame.p !== 'raining') {
      setBagCooldown(false)
      if (bagCooldownTimerRef.current !== null) {
        window.clearTimeout(bagCooldownTimerRef.current)
        bagCooldownTimerRef.current = null
      }
    }
    return () => {
      if (bagCooldownTimerRef.current !== null) {
        window.clearTimeout(bagCooldownTimerRef.current)
        bagCooldownTimerRef.current = null
      }
    }
  }, [syncFrame.g, syncFrame.p])

  useEffect(() => {
    if (syncFrame.g !== 'tug_of_war' || syncFrame.p !== 'running') {
      pendingDeltaRef.current = 0
      return undefined
    }
    const timer = window.setInterval(() => {
      if (pendingDeltaRef.current > 0) {
        onSendWs({ type: 'tug_batch', delta: pendingDeltaRef.current })
        pendingDeltaRef.current = 0
      }
    }, TUG_BATCH_WINDOW_MS)
    return () => {
      window.clearInterval(timer)
      pendingDeltaRef.current = 0
    }
  }, [syncFrame.g, syncFrame.p, onSendWs])

  const triggerPowerHit = useCallback(() => {
    if (syncFrame.p !== 'running') return
    pendingDeltaRef.current += 1
    setLocalCombo((prev) => prev + 1)
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12)
    }
  }, [syncFrame.p])

  const handleBarrageSubmit = (event: FormEvent) => {
    event.preventDefault()
    const text = barrageInput.trim()
    if (!text) return
    onSendWs({ type: 'send_barrage', content: text })
    setBarrageInput('')
  }

  const handleGrabBag = () => {
    if (bagCooldown || syncFrame.p !== 'raining' || syncFrame.lb <= 0) return
    setBagCooldown(true)
    onSendWs({ type: 'grab_bag' })
    bagCooldownTimerRef.current = window.setTimeout(() => {
      setBagCooldown(false)
      bagCooldownTimerRef.current = null
    }, GRAB_BAG_COOLDOWN_MS)
  }

  const quizOptionCount = Math.min(OPTION_LABELS.length, Math.max(2, syncFrame.oc))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* 游戏交互主体区 */}
      <section
        className="velvet-surface"
        style={{
          borderRadius: 18,
          padding: 18,
        }}
      >
        {syncFrame.g === 'idle' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <strong style={{ fontSize: 15 }}>现场互动游戏大厅</strong>
              <span style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                阵营：{camp === 'red' ? '炽焰红方' : '极光蓝方'}
              </span>
            </div>
            <div
              style={{
                padding: '16px 14px',
                borderRadius: 12,
                background: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
                fontSize: 13,
                color: 'var(--on-surface-variant)',
                lineHeight: 1.55,
              }}
            >
              您已成功加入大屏抽奖池。主持人开启「一站到底」「红蓝大拔河」或「天降福袋雨」时，此区域将自动切换为专属互动手柄。
            </div>
          </div>
        )}

        {syncFrame.g === 'survivor_quiz' && (
          <div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--primary)' }}>
                <BoltIcon size={16} /> 一站到底淘汰赛
              </strong>
              <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
                全场幸存 {syncFrame.sc} 人
              </span>
            </div>
            {syncFrame.p !== 'answering' ? (
              <p style={{ color: 'var(--on-surface-variant)', fontSize: 13, padding: '18px 0' }}>
                请留意大屏题目，等待下一题抢答开启...
              </p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {Array.from({ length: quizOptionCount }).map((_, idx) => {
                  const label = OPTION_LABELS[idx]
                  const active = selectedQuizIdx === idx
                  return (
                    <button
                      key={label}
                      type="button"
                      disabled={selectedQuizIdx !== null}
                      onClick={() => {
                        setSelectedQuizIdx(idx)
                        onSendWs({ type: 'quiz_answer', option_index: idx })
                      }}
                      className={`btn ${active ? 'btn-primary' : 'btn-secondary'}`}
                      style={{ height: 68, fontSize: 20, borderRadius: 14 }}
                    >
                      选项 {label}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {syncFrame.g === 'tug_of_war' && (
          <div
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null
            }}
            onTouchMove={(e) => {
              const currentX = e.touches[0]?.clientX
              if (
                touchStartXRef.current !== null &&
                currentX !== undefined &&
                Math.abs(currentX - touchStartXRef.current) > 28
              ) {
                touchStartXRef.current = currentX
                triggerPowerHit()
              }
            }}
            onTouchEnd={() => {
              touchStartXRef.current = null
            }}
            onTouchCancel={() => {
              touchStartXRef.current = null
            }}
            style={{ textAlign: 'center', touchAction: 'none', userSelect: 'none' }}
          >
            <div
              className="tnum"
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 13,
                fontWeight: 700,
                marginBottom: 12,
              }}
            >
              <span style={{ color: 'var(--team-red)' }}>红方 {syncFrame.r}</span>
              <span style={{ color: 'var(--team-blue)' }}>蓝方 {syncFrame.b}</span>
            </div>
            <button
              type="button"
              disabled={syncFrame.p !== 'running'}
              onClick={triggerPowerHit}
              style={{
                width: '100%',
                height: 176,
                borderRadius: 20,
                border: `1px solid ${camp === 'red' ? 'rgba(244,63,94,0.65)' : 'rgba(56,189,248,0.65)'}`,
                background:
                  camp === 'red'
                    ? 'radial-gradient(circle at 50% 40%, rgba(244, 63, 94, 0.36), rgba(38, 15, 22, 0.96))'
                    : 'radial-gradient(circle at 50% 40%, rgba(56, 189, 248, 0.34), rgba(20, 15, 36, 0.96))',
                color: 'var(--on-surface)',
                touchAction: 'none',
                userSelect: 'none',
                cursor: 'pointer',
              }}
            >
              <div className="mono" style={{ fontSize: 11, letterSpacing: 2, color: 'var(--primary)' }}>
                {camp === 'red' ? 'CRIMSON TEAM' : 'AZURE TEAM'} · TAP OR SWIPE
              </div>
              <div className="mono" style={{ fontSize: 44, fontWeight: 800, margin: '6px 0' }}>
                {localCombo}
              </div>
              <div style={{ fontSize: 13, color: 'var(--on-surface-variant)' }}>
                {syncFrame.p === 'running' ? '狂点或左右滑屏蓄力（200ms 削峰上报）' : '等待主持人吹哨开赛'}
              </div>
            </button>
          </div>
        )}

        {syncFrame.g === 'barrage_lucky_bag' && (
          <div style={{ textAlign: 'center' }}>
            <div style={{ fontSize: 14, color: 'var(--secondary)', marginBottom: 12 }}>
              天降福袋雨 · 剩余 <strong className="mono">{syncFrame.lb}</strong> 个
            </div>
            <button
              type="button"
              disabled={bagCooldown || syncFrame.p !== 'raining' || syncFrame.lb <= 0}
              onClick={handleGrabBag}
              className="btn btn-primary"
              style={{ width: '100%', height: 116, fontSize: 19, borderRadius: 16 }}
            >
              {syncFrame.p === 'raining'
                ? bagCooldown
                  ? '正在拆开福袋...'
                  : '点击抢拆幸运福袋'
                : '发送祝福弹幕参与定格抽锦鲤'}
            </button>
            {bagNotice && (
              <div style={{ marginTop: 10, color: 'var(--success)', fontSize: 13, fontWeight: 600 }}>
                {bagNotice}
              </div>
            )}
          </div>
        )}
      </section>

      {/* 底部常驻弹幕发送栏 */}
      <form
        onSubmit={handleBarrageSubmit}
        className="velvet-surface"
        style={{
          display: 'flex',
          gap: 8,
          padding: 10,
          borderRadius: 999,
        }}
      >
        <input
          style={{
            flex: 1,
            borderRadius: 999,
            border: 'none',
            background: 'transparent',
            padding: '6px 12px',
          }}
          maxLength={48}
          placeholder="发送祝福弹幕至大屏..."
          value={barrageInput}
          onChange={(e) => setBarrageInput(e.target.value)}
        />
        <button
          type="submit"
          disabled={!barrageInput.trim()}
          aria-label="发送弹幕"
          className="btn btn-primary"
          style={{ width: 40, height: 40, padding: 0, borderRadius: '50%' }}
        >
          <SendIcon size={16} />
        </button>
      </form>
    </div>
  )
}
