import { useCallback, useEffect, useRef, useState } from 'react'
import type { CampType, CompactMobileSyncFrame } from '../../types/domain'

interface MobileGamePadProps {
  camp: CampType
  syncFrame: CompactMobileSyncFrame
  bagNotice: string
  onSendWs: (payload: Record<string, unknown>) => void
}

const OPTION_LABELS = ['A', 'B', 'C', 'D']
const TUG_BATCH_WINDOW_MS = 200

/**
 * 手机端现场互动游戏手柄：
 * 采用触控连击与左右滑屏等效交互替代 DeviceMotionEvent，彻底规避 iOS 局域网 HTTP 禁用陀螺仪陷阱
 * @param props 阵营、1Hz 同步帧与上行 WebSocket 回调
 * @returns 动态切换的游戏操控界面
 */
export function MobileGamePad({ camp, syncFrame, bagNotice, onSendWs }: MobileGamePadProps) {
  const [selectedQuizIdx, setSelectedQuizIdx] = useState<number | null>(null)
  const [localCombo, setLocalCombo] = useState<number>(0)
  const [barrageInput, setBarrageInput] = useState<string>('')
  const pendingDeltaRef = useRef<number>(0)
  const touchStartXRef = useRef<number | null>(null)

  // NOTE: 每进入新一轮答题自动清空上一题本地选中态
  useEffect(() => {
    if (syncFrame.p === 'answering') {
      setSelectedQuizIdx(null)
    }
  }, [syncFrame.p, syncFrame.oc])

  // NOTE: 切换游戏模式或拔河阶段（切回非 running 或新一轮重新 running）时重置本地连击计数
  useEffect(() => {
    setLocalCombo(0)
  }, [syncFrame.g, syncFrame.p])

  // NOTE: 200ms 微批窗口合并拔河点击与滑屏增量，将千人并发上行服务端 QPS 降低 80% 以上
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
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(12)
    }
  }, [syncFrame.p])

  const handleBarrageSend = () => {
    const text = barrageInput.trim()
    if (!text) return
    onSendWs({ type: 'send_barrage', content: text })
    setBarrageInput('')
  }

  return (
    <div
      style={{
        background: 'var(--bg-panel)',
        borderRadius: 16,
        padding: 18,
        border: '1px solid var(--border-subtle)',
      }}
    >
      {/* 常驻弹幕发送栏 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 18 }}>
        <input
          style={{ flex: 1 }}
          maxLength={48}
          placeholder="发送星光弹幕上大屏..."
          value={barrageInput}
          onChange={(e) => setBarrageInput(e.target.value)}
        />
        <button
          type="button"
          onClick={handleBarrageSend}
          style={{ padding: '0 16px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          发送
        </button>
      </div>

      {syncFrame.g === 'idle' && (
        <div style={{ textAlign: 'center', padding: '24px 8px', color: 'var(--text-muted)' }}>
          您已进入现场奖池（阵营：{camp === 'red' ? '红方战队' : '蓝方战队'}）。
          请留意大屏抽奖滚动与主持人互动口令！
        </div>
      )}

      {syncFrame.g === 'survivor_quiz' && (
        <div>
          <h3 style={{ marginBottom: 10 }}>
            一站到底淘汰赛 · 当前全场幸存 {syncFrame.sc} 人
          </h3>
          {syncFrame.p !== 'answering' ? (
            <p style={{ color: 'var(--text-muted)' }}>请看大屏题目，等待下一题抢答开启...</p>
          ) : (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              {Array.from({ length: Math.max(2, syncFrame.oc) }).map((_, idx) => (
                <button
                  key={OPTION_LABELS[idx]}
                  type="button"
                  disabled={selectedQuizIdx !== null}
                  onClick={() => {
                    setSelectedQuizIdx(idx)
                    onSendWs({ type: 'quiz_answer', option_index: idx })
                  }}
                  style={{
                    padding: '22px 0',
                    fontSize: 22,
                    background:
                      selectedQuizIdx === idx ? 'var(--accent-gold)' : 'var(--bg-card)',
                    color: selectedQuizIdx === idx ? '#111827' : '#fff',
                  }}
                >
                  选项 {OPTION_LABELS[idx]}
                </button>
              ))}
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
          style={{ textAlign: 'center' }}
        >
          <div style={{ marginBottom: 10, fontWeight: 700 }}>
            红蓝大拔河 · 红方 {syncFrame.r} vs 蓝方 {syncFrame.b}
          </div>
          <button
            type="button"
            disabled={syncFrame.p !== 'running'}
            onClick={triggerPowerHit}
            style={{
              width: '100%',
              height: 150,
              borderRadius: 20,
              fontSize: 24,
              background: camp === 'red' ? 'var(--accent-red)' : 'var(--accent-blue)',
              color: '#fff',
            }}
          >
            {syncFrame.p === 'running'
              ? `狂点或左右滑屏蓄力！(${localCombo})`
              : '等待主持人吹哨开赛'}
          </button>
        </div>
      )}

      {syncFrame.g === 'barrage_lucky_bag' && (
        <div style={{ textAlign: 'center' }}>
          <div style={{ marginBottom: 12 }}>
            天降福袋雨 · 剩余福袋：{syncFrame.lb} 个
          </div>
          <button
            type="button"
            disabled={syncFrame.p !== 'raining' || syncFrame.lb <= 0}
            onClick={() => onSendWs({ type: 'grab_bag' })}
            style={{
              width: '100%',
              height: 130,
              fontSize: 22,
              borderRadius: 18,
              background: 'linear-gradient(135deg, #ef4444, #f59e0b)',
              color: '#fff',
            }}
          >
            {syncFrame.p === 'raining' ? '点击抢拆幸运福袋！' : '发送祝福弹幕参与定格抽锦鲤'}
          </button>
          {bagNotice && (
            <div style={{ marginTop: 10, color: 'var(--accent-gold)', fontWeight: 700 }}>
              {bagNotice}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
