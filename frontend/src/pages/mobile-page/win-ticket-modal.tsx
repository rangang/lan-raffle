import { useEffect, useState } from 'react'
import { ShieldCheckIcon, TrophyIcon } from '../../components/icons'
import type { ParticipantSelfTicket } from '../../types/domain'

interface WinTicketModalProps {
  tickets: ParticipantSelfTicket[]
}

/**
 * 独立动态防伪时钟子组件，将 110ms 高频重绘隔离在文本节点内部，避免整张奖券列表反复渲染
 * @returns 实时跳动的毫秒级防伪时间戳
 */
function LiveAntiFakeClock() {
  const [clockText, setClockText] = useState<string>('')

  useEffect(() => {
    const update = () => {
      const now = new Date()
      const hhmmss = now.toLocaleTimeString('zh-CN', { hour12: false })
      const ms = String(now.getMilliseconds()).padStart(3, '0')
      setClockText(`${hhmmss}.${ms}`)
    }
    update()
    const timer = window.setInterval(update, 110)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div
      className="mono"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 6,
        fontSize: 11,
        color: 'var(--on-surface-variant)',
      }}
    >
      <span className="live-dot" style={{ width: 6, height: 6 }} />
      <span>{clockText || '校验中'} · 动态防伪校验中</span>
    </div>
  )
}

/**
 * 展示个人中奖结果及带金属流光与实时跳动防伪时钟的 6 位核销凭证（还原 Stitch Mobile Pass 质感）
 * @param props 个人中奖凭证列表
 * @returns 中奖核销卡片列表
 */
export function WinTicketModal({ tickets }: WinTicketModalProps) {
  if (tickets.length === 0) {
    return null
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 18 }}>
      {tickets.map((ticket) => (
        <article
          key={ticket.win_record_id}
          className="velvet-rim-card breathing-badge"
          style={{
            borderRadius: 18,
            padding: 18,
            borderColor: 'rgba(243, 198, 182, 0.56)',
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span
              className="pill-badge"
              style={{
                background: 'var(--secondary-container)',
                color: 'var(--primary)',
                borderColor: 'rgba(243, 198, 182, 0.35)',
                padding: '3px 10px',
              }}
            >
              <TrophyIcon size={13} />
              恭喜中奖 · 现场凭证
            </span>
            <span
              className="mono"
              style={{
                fontSize: 11,
                color: ticket.status === 'redeemed' ? 'var(--success)' : 'var(--secondary)',
              }}
            >
              {ticket.status === 'redeemed' ? 'REDEEMED' : 'VALID'}
            </span>
          </div>

          <div>
            <h2 className="champagne-text" style={{ fontSize: 22, fontWeight: 800 }}>
              {ticket.prize_name}
              {ticket.reward_desc ? ` · ${ticket.reward_desc}` : ''}
            </h2>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 4 }}>
              请前往核销台出示下方动态核销码领奖
            </p>
          </div>

          <div
            style={{
              background: 'rgba(20, 7, 11, 0.72)',
              border: '1px solid rgba(243, 198, 182, 0.35)',
              borderRadius: 12,
              padding: '14px 12px',
              textAlign: 'center',
            }}
          >
            <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>6 位防伪核销码</div>
            <div
              className="mono"
              style={{
                letterSpacing: 7,
                fontSize: 32,
                fontWeight: 800,
                color: 'var(--primary)',
                margin: '4px 0',
              }}
            >
              {ticket.redemption_code}
            </div>
            <LiveAntiFakeClock />
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 8,
              borderTop: '1px solid var(--outline-variant)',
              fontSize: 12,
              color: 'var(--secondary)',
            }}
          >
            <span>
              {ticket.status === 'redeemed' ? '已完成领奖核销' : '动态防伪凭证 · 截图无效'}
            </span>
            <ShieldCheckIcon size={16} />
          </div>
        </article>
      ))}
    </div>
  )
}
