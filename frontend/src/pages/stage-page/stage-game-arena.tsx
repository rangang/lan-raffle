import type { StageGameState } from '../../types/domain'
import { CashRushStage, MajorityVoteStage, MosaicRevealStage } from './stage-phase2-games'

interface StageGameArenaProps {
  game: StageGameState
}

const OPTION_CODES = ['A', 'B', 'C', 'D']

/**
 * 绛红丝绒大屏六大互动游戏舞台（一站到底 / 红蓝能量大拔河 / 星光弹幕墙与福袋雨 / 疯狂数钞票 / 心有灵犀 / 马赛克大揭秘）
 * @param props 经 rAF 节流合并后的游戏舞台状态
 * @returns 对应游戏的舞台视觉组件
 */
export function StageGameArena({ game }: StageGameArenaProps) {
  if (game.active_game === 'cash_rush') {
    return <CashRushStage game={game} />
  }

  if (game.active_game === 'majority_vote') {
    return <MajorityVoteStage game={game} />
  }

  if (game.active_game === 'mosaic_reveal') {
    return <MosaicRevealStage game={game} />
  }

  if (game.active_game === 'survivor_quiz') {
    const totalVotes = Object.values(game.option_counts).reduce((acc, n) => acc + n, 0)

    return (
      <div style={{ maxWidth: 1020, margin: '28px auto', padding: '0 32px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            paddingBottom: 20,
            marginBottom: 24,
            borderBottom: '1px solid var(--outline-variant)',
          }}
        >
          <div>
            <div className="mono" style={{ fontSize: 12, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
              SURVIVOR QUIZ · AUTHORITY TIMER
            </div>
            <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
              一站到底 · 千人极限淘汰赛
            </h2>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>当前全场幸存者</div>
            <div className="mono champagne-text" style={{ fontSize: 48, fontWeight: 800, lineHeight: 1.05 }}>
              {game.survivor_count}
              <span style={{ fontSize: 18, marginLeft: 6 }}>人</span>
            </div>
          </div>
        </div>

        <div
          className="velvet-rim-card"
          style={{
            padding: '28px 34px',
            borderRadius: 20,
            fontSize: 28,
            fontWeight: 700,
            lineHeight: 1.45,
            marginBottom: 24,
          }}
        >
          {game.question_prompt || '请全场手机准备，等待主持人推送下一题...'}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
          {game.question_options.map((opt, idx) => {
            const code = OPTION_CODES[idx] ?? String(idx + 1)
            const isCorrect = game.revealed_answer_index === idx
            const voteCount = game.option_counts[idx] ?? 0
            const pct = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0
            return (
              <div
                key={`${code}-${opt}`}
                className="velvet-surface"
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  padding: '22px 26px',
                  borderRadius: 16,
                  fontSize: 22,
                  borderColor: isCorrect ? 'rgba(74, 222, 128, 0.7)' : 'var(--outline-variant)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: '0 auto 0 0',
                    width: `${pct}%`,
                    background: isCorrect
                      ? 'rgba(74, 222, 128, 0.18)'
                      : 'rgba(243, 198, 182, 0.12)',
                    transition: 'width 0.25s ease',
                    pointerEvents: 'none',
                  }}
                />
                <span style={{ position: 'relative', zIndex: 1 }}>
                  <strong style={{ color: isCorrect ? 'var(--success)' : 'var(--primary)', marginRight: 10 }}>
                    {code}.
                  </strong>
                  {opt}
                </span>
                <span
                  className="mono"
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    fontSize: 16,
                    color: isCorrect ? 'var(--success)' : 'var(--secondary)',
                  }}
                >
                  {voteCount} 票
                </span>
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  if (game.active_game === 'tug_of_war') {
    const total = Math.max(1, game.red_score + game.blue_score)
    const redPercent =
      game.red_score === 0 && game.blue_score === 0 ? 50 : Math.round((game.red_score / total) * 100)

    return (
      <div style={{ maxWidth: 1100, margin: '28px auto', padding: '0 32px' }}>
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <div className="mono" style={{ fontSize: 12, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
            TEAM BATTLE · WINNER GETS 2X RAFFLE WEIGHT
          </div>
          <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
            红蓝阵营大拔河 · 获胜阵营抽奖权重翻倍
          </h2>
        </div>

        <div
          className="tnum"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: 14,
            fontSize: 28,
            fontWeight: 800,
          }}
        >
          <span style={{ color: 'var(--team-red)' }}>
            炽焰红方 <span className="mono">{game.red_score.toLocaleString()}</span> ({redPercent}%)
          </span>
          <span style={{ color: 'var(--team-blue)' }}>
            ({100 - redPercent}%) <span className="mono">{game.blue_score.toLocaleString()}</span> 极光蓝方
          </span>
        </div>

        {/* 激光双轨能量进度条 */}
        <div
          style={{
            position: 'relative',
            height: 28,
            borderRadius: 999,
            background: 'var(--surface-low)',
            border: '1px solid var(--outline-strong)',
            display: 'flex',
            marginBottom: 34,
            boxShadow: '0 0 36px rgba(243, 198, 182, 0.16)',
          }}
        >
          <div
            style={{
              width: `${redPercent}%`,
              borderRadius: '999px 0 0 999px',
              background: 'linear-gradient(90deg, rgba(244, 63, 94, 0.45), #f43f5e)',
              transition: 'width 0.14s linear',
            }}
          />
          <div
            style={{
              width: `${100 - redPercent}%`,
              borderRadius: '0 999px 999px 0',
              background: 'linear-gradient(90deg, #38bdf8, rgba(56, 189, 248, 0.45))',
              transition: 'width 0.14s linear',
            }}
          />
          <div
            style={{
              position: 'absolute',
              top: '50%',
              left: `${redPercent}%`,
              transform: 'translate(-50%, -50%)',
              width: 34,
              height: 34,
              borderRadius: '50%',
              background: '#faf3f0',
              border: '3px solid var(--primary)',
              boxShadow: '0 0 28px 6px rgba(243, 198, 182, 0.78)',
              transition: 'left 0.14s linear',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
          <div className="velvet-surface" style={{ padding: '20px 24px', borderRadius: 18 }}>
            <h3 style={{ color: 'var(--team-red)', marginBottom: 14, fontSize: 16 }}>
              红方出力猛将榜 TOP 5
            </h3>
            {game.red_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--outline-variant)',
                  fontSize: 17,
                }}
              >
                <span>
                  <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                    0{index + 1}
                  </span>
                  {item.display_name}{' '}
                  <small style={{ color: 'var(--on-surface-variant)' }}>({item.group_name})</small>
                </span>
                <strong className="mono">{item.score}</strong>
              </div>
            ))}
          </div>

          <div className="velvet-surface" style={{ padding: '20px 24px', borderRadius: 18 }}>
            <h3 style={{ color: 'var(--team-blue)', marginBottom: 14, fontSize: 16 }}>
              蓝方出力猛将榜 TOP 5
            </h3>
            {game.blue_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '10px 0',
                  borderBottom: '1px solid var(--outline-variant)',
                  fontSize: 17,
                }}
              >
                <span>
                  <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                    0{index + 1}
                  </span>
                  {item.display_name}{' '}
                  <small style={{ color: 'var(--on-surface-variant)' }}>({item.group_name})</small>
                </span>
                <strong className="mono">{item.score}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1080, margin: '28px auto', padding: '0 32px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <div>
          <div className="mono" style={{ fontSize: 12, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
            STARLIGHT BARRAGE &amp; LUCKY BAG RAIN
          </div>
          <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
            星光弹幕墙 &amp; 天降福袋雨
          </h2>
        </div>
        <div className="velvet-rim-card" style={{ padding: '10px 22px', borderRadius: 999, fontSize: 18 }}>
          剩余福袋 <strong className="mono" style={{ color: 'var(--secondary)', fontSize: 24, marginLeft: 6 }}>{game.remaining_lucky_bags}</strong>
        </div>
      </div>

      {game.frozen_winner && (
        <div
          className="velvet-rim-card breathing-badge"
          style={{
            padding: '28px 34px',
            marginBottom: 26,
            borderRadius: 20,
            textAlign: 'center',
            borderColor: 'rgba(243, 198, 182, 0.65)',
          }}
        >
          <div className="mono" style={{ color: 'var(--primary)', fontSize: 12, letterSpacing: 3 }}>
            FROZEN BARRAGE LUCKY WINNER
          </div>
          <div className="champagne-text" style={{ fontSize: 38, fontWeight: 800, margin: '8px 0' }}>
            {game.frozen_winner.display_name}
          </div>
          <div style={{ fontSize: 22, color: 'var(--on-surface)' }}>“{game.frozen_winner.content}”</div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {game.recent_barrages.map((item) => (
          <div
            key={item.barrage_id}
            className="velvet-surface"
            style={{
              padding: '12px 22px',
              borderRadius: 999,
              fontSize: 19,
            }}
          >
            <strong style={{ color: 'var(--primary)', marginRight: 8 }}>{item.display_name}</strong>
            <span>{item.content}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
