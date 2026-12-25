import type { StageGameState } from '../../types/domain'

interface StageGameArenaProps {
  game: StageGameState
}

const OPTION_CODES = ['A', 'B', 'C', 'D']

/**
 * 大屏三大千人互动游戏竞技舞台视图（一站到底 / 红蓝大拔河 / 星光弹幕墙与福袋雨）
 * @param props 经 rAF 节流合并后的游戏舞台状态
 * @returns 对应游戏的舞台视觉组件
 */
export function StageGameArena({ game }: StageGameArenaProps) {
  if (game.active_game === 'survivor_quiz') {
    return (
      <div style={{ maxWidth: 1000, margin: '36px auto', padding: 28 }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: 24,
          }}
        >
          <h2 style={{ fontSize: 34, color: 'var(--accent-gold)' }}>一站到底 · 千人极限淘汰赛</h2>
          <div
            style={{
              fontSize: 32,
              fontWeight: 900,
              background: 'var(--bg-card)',
              padding: '10px 24px',
              borderRadius: 14,
              border: '2px solid var(--accent-gold)',
            }}
          >
            当前幸存：{game.survivor_count} 人
          </div>
        </div>

        <div
          style={{
            background: 'var(--bg-panel)',
            padding: 32,
            borderRadius: 20,
            fontSize: 30,
            fontWeight: 700,
            marginBottom: 24,
          }}
        >
          {game.question_prompt || '请全场手机准备，等待主持人推送题目...'}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 18 }}>
          {game.question_options.map((opt, idx) => {
            const optionCode = OPTION_CODES[idx] ?? String(idx + 1)
            const isCorrect = game.revealed_answer_index === idx
            const voteCount = game.option_counts[idx] ?? 0
            return (
              <div
                key={`${optionCode}-${opt}`}
                style={{
                  padding: 24,
                  borderRadius: 16,
                  fontSize: 24,
                  background: isCorrect ? 'rgba(16, 185, 129, 0.28)' : 'var(--bg-card)',
                  border: isCorrect ? '3px solid var(--accent-green)' : '1px solid var(--border-subtle)',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>
                  {optionCode}. {opt}
                </span>
                <span style={{ color: 'var(--accent-gold)' }}>{voteCount} 票</span>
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
      <div style={{ maxWidth: 1120, margin: '36px auto', padding: 24 }}>
        <h2 style={{ textAlign: 'center', fontSize: 36, marginBottom: 24, color: 'var(--accent-gold)' }}>
          红蓝阵营大拔河 · 获胜阵营全员抽奖权重翻倍！
        </h2>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            marginBottom: 12,
            padding: '0 6px',
            fontSize: 28,
            fontWeight: 900,
          }}
        >
          <span style={{ color: 'var(--accent-red)' }}>
            红方 {game.red_score}（{redPercent}%）
          </span>
          <span style={{ color: 'var(--accent-blue)' }}>
            （{100 - redPercent}%）{game.blue_score} 蓝方
          </span>
        </div>

        <div
          style={{
            height: 44,
            borderRadius: 22,
            overflow: 'hidden',
            display: 'flex',
            border: '3px solid #fff',
            marginBottom: 32,
          }}
        >
          <div
            style={{
              width: `${redPercent}%`,
              background: 'var(--accent-red)',
              transition: 'width 0.12s linear',
            }}
          />
          <div
            style={{
              width: `${100 - redPercent}%`,
              background: 'var(--accent-blue)',
              transition: 'width 0.12s linear',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 28 }}>
          <div style={{ background: 'var(--bg-panel)', padding: 20, borderRadius: 16 }}>
            <h3 style={{ color: 'var(--accent-red)', marginBottom: 12 }}>红方出力猛将榜 Top 5</h3>
            {game.red_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 20 }}
              >
                <span>
                  #{index + 1} {item.display_name} ({item.group_name})
                </span>
                <strong>{item.score}</strong>
              </div>
            ))}
          </div>

          <div style={{ background: 'var(--bg-panel)', padding: 20, borderRadius: 16 }}>
            <h3 style={{ color: 'var(--accent-blue)', marginBottom: 12 }}>蓝方出力猛将榜 Top 5</h3>
            {game.blue_top5.map((item, index) => (
              <div
                key={item.participant_id}
                style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', fontSize: 20 }}
              >
                <span>
                  #{index + 1} {item.display_name} ({item.group_name})
                </span>
                <strong>{item.score}</strong>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1080, margin: '32px auto', padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 20 }}>
        <h2 style={{ fontSize: 34, color: 'var(--accent-gold)' }}>星光弹幕墙 & 天降福袋雨</h2>
        <div style={{ fontSize: 26, fontWeight: 800 }}>剩余福袋：{game.remaining_lucky_bags} 个</div>
      </div>

      {game.frozen_winner && (
        <div
          className="breathing-badge"
          style={{
            padding: 28,
            marginBottom: 24,
            borderRadius: 18,
            background: 'linear-gradient(135deg, #422006, #1e2846)',
            border: '3px solid var(--accent-gold)',
            textAlign: 'center',
          }}
        >
          <div style={{ color: 'var(--accent-gold)', fontSize: 18 }}>定格弹幕锦鲤得主</div>
          <div style={{ fontSize: 36, fontWeight: 900, margin: '8px 0' }}>
            {game.frozen_winner.display_name}
          </div>
          <div style={{ fontSize: 24 }}>“{game.frozen_winner.content}”</div>
        </div>
      )}

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14 }}>
        {game.recent_barrages.map((item) => (
          <div
            key={item.barrage_id}
            style={{
              padding: '12px 20px',
              borderRadius: 999,
              background: 'var(--bg-card)',
              border: '1px solid var(--border-subtle)',
              fontSize: 20,
            }}
          >
            <strong style={{ color: 'var(--accent-gold)' }}>{item.display_name}：</strong>
            <span>{item.content}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
