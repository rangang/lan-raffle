import type { ParticipantSelfTicket } from '../../types/domain'

interface WinTicketModalProps {
  tickets: ParticipantSelfTicket[]
}

/**
 * 展示个人中奖结果及带动态呼吸防伪效果的 6 位核销验证码
 * @param props 个人中奖凭证列表
 * @returns 中奖核销卡片列表
 */
export function WinTicketModal({ tickets }: WinTicketModalProps) {
  if (tickets.length === 0) {
    return null
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
      {tickets.map((ticket) => (
        <div
          key={ticket.win_record_id}
          className="breathing-badge"
          style={{
            background: 'linear-gradient(135deg, #3b2a0a, #1e2846)',
            border: '2px solid var(--accent-gold)',
            borderRadius: 14,
            padding: 16,
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: 13, color: 'var(--accent-gold)', fontWeight: 700 }}>
            恭喜中奖 · 请出示此动态防伪核销码领奖
          </div>
          <div style={{ fontSize: 20, fontWeight: 800, margin: '6px 0' }}>
            {ticket.prize_name} {ticket.reward_desc ? `· ${ticket.reward_desc}` : ''}
          </div>
          <div
            style={{
              letterSpacing: 6,
              fontSize: 28,
              fontWeight: 900,
              color: '#fff',
              background: 'rgba(0,0,0,0.35)',
              padding: '8px 12px',
              borderRadius: 10,
              display: 'inline-block',
            }}
          >
            {ticket.redemption_code}
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 6 }}>
            状态：{ticket.status === 'redeemed' ? '已核销领奖' : '待现场核销（截图无效）'}
          </div>
        </div>
      ))}
    </div>
  )
}
