import { useCallback, useEffect, useState } from 'react'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { useParticipantSession } from '../../hooks/use-participant-session'
import type { CompactMobileSyncFrame, ParticipantSelfTicket } from '../../types/domain'
import { JoinApplyForm } from './join-apply-form'
import { MobileGamePad } from './mobile-game-pad'
import { WinTicketModal } from './win-ticket-modal'

const INITIAL_SYNC_FRAME: CompactMobileSyncFrame = {
  t: 'sync',
  g: 'idle',
  p: 'idle',
  sc: 0,
  oc: 2,
  r: 0,
  b: 0,
  lb: 0,
}

/**
 * 局域网手机端 H5 顶层视图（与 Three.js 完全物理分包隔离）
 * @returns 手机端交互页面
 */
export default function MobilePage() {
  const { sessionState, loading, errorMsg, refreshMe, submitJoinApplication, appendTicket } =
    useParticipantSession()
  const [syncFrame, setSyncFrame] = useState<CompactMobileSyncFrame>(INITIAL_SYNC_FRAME)
  const [bagNotice, setBagNotice] = useState<string>('')

  // NOTE: 当游戏状态切离弹幕福袋雨时清空上一轮的抢福袋结果提示
  useEffect(() => {
    if (syncFrame.g !== 'barrage_lucky_bag') {
      setBagNotice('')
    }
  }, [syncFrame.g])

  const handleWsMessage = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.t === 'sync') {
        setSyncFrame(payload as unknown as CompactMobileSyncFrame)
      } else if (payload.type === 'personal_win' && payload.ticket) {
        appendTicket(payload.ticket as ParticipantSelfTicket)
      } else if (payload.type === 'review_result') {
        void refreshMe()
      } else if (payload.type === 'bag_result') {
        setBagNotice(payload.won ? '恭喜抢到幸运福袋！' : '手慢一步，继续加油！')
      }
    },
    [appendTicket, refreshMe],
  )

  const isJoined = Boolean(sessionState?.joined && sessionState.participant)
  const { connected, sendJson } = useLanWebSocket({
    channelPath: '/ws/participant',
    enabled: isJoined,
    onMessage: handleWsMessage,
  })

  if (loading) {
    return <div style={{ padding: 32, textAlign: 'center' }}>正在连接现场主机...</div>
  }

  if (!sessionState || !sessionState.joined || !sessionState.participant) {
    return (
      <>
        {errorMsg && (
          <div
            style={{
              maxWidth: 420,
              margin: '16px auto 0',
              padding: '0 16px',
              color: 'var(--accent-red)',
              fontSize: 13,
              textAlign: 'center',
            }}
          >
            {errorMsg}
          </div>
        )}
        <JoinApplyForm
          sessionTitle={sessionState?.session_title || '现场互动抽奖'}
          allowJoin={sessionState?.allow_join ?? true}
          requirePin={sessionState?.require_pin ?? false}
          onSubmit={submitJoinApplication}
        />
      </>
    )
  }

  const person = sessionState.participant

  return (
    <div style={{ maxWidth: 460, margin: '0 auto', padding: 16 }}>
      <header
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '12px 16px',
          background: 'var(--bg-panel)',
          borderRadius: 12,
          marginBottom: 14,
        }}
      >
        <div>
          <div style={{ fontWeight: 700 }}>
            {person.display_name}{' '}
            <span style={{ color: 'var(--accent-gold)' }}>{person.lucky_number}</span>
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
            {person.group_name} · 抽奖权重 x{person.weight_bonus}
          </div>
        </div>
        <span
          style={{
            fontSize: 12,
            padding: '4px 10px',
            borderRadius: 999,
            background: connected ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)',
            color: connected ? 'var(--accent-green)' : 'var(--accent-red)',
          }}
        >
          {connected ? '实时在线' : '重连中(资格已保留)'}
        </span>
      </header>

      {errorMsg && (
        <div style={{ color: 'var(--accent-red)', marginBottom: 12, fontSize: 13 }}>{errorMsg}</div>
      )}

      <WinTicketModal tickets={sessionState.tickets} />

      {person.review_status === 'pending' ? (
        <div
          style={{
            padding: 24,
            background: 'var(--bg-panel)',
            borderRadius: 14,
            textAlign: 'center',
          }}
        >
          您的入池申请已提交，正在等待主持人或店员审核确认，审核通过后将自动切入抽奖池。
        </div>
      ) : person.review_status === 'rejected' ? (
        <div
          style={{
            padding: 24,
            background: 'var(--bg-panel)',
            borderRadius: 14,
            textAlign: 'center',
            color: 'var(--accent-red)',
          }}
        >
          抱歉，您的入池申请未通过现场核验。
        </div>
      ) : (
        <MobileGamePad
          camp={person.camp}
          syncFrame={syncFrame}
          bagNotice={bagNotice}
          onSendWs={sendJson}
        />
      )}
    </div>
  )
}
