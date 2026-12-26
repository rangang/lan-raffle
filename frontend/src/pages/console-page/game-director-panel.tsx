import { useRef, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { StageGameState } from '../../types/domain'

interface GameDirectorPanelProps {
  game: StageGameState
  onRefresh: () => Promise<void>
}

/**
 * 三大王牌千人互动游戏导播控场面板
 * @param props 当前游戏状态与刷新回调
 * @returns 游戏导播卡片
 */
export function GameDirectorPanel({ game, onRefresh }: GameDirectorPanelProps) {
  const [questionPrompt, setQuestionPrompt] = useState<string>('公司成立于哪一年？')
  const [optionsText, setOptionsText] = useState<string>('2018年,2020年,2022年,2024年')
  const [correctIndex, setCorrectIndex] = useState<number>(1)
  const [bagQuota, setBagQuota] = useState<number>(20)
  const [statusNotice, setStatusNotice] = useState<string>('')
  const [busy, setBusy] = useState<boolean>(false)
  const busyRef = useRef<boolean>(false)

  const sendCommand = async (body: Record<string, unknown>) => {
    // NOTE: 同步 ref 锁防止同帧双击重复下发切场或结算指令
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setStatusNotice('')
    try {
      await requestJson('/api/v1/admin/game/command', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      await onRefresh()
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '发送游戏导播指令失败')
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const handlePushQuiz = async () => {
    const opts = optionsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)
    if (opts.length < 2) {
      setStatusNotice('请至少输入 2 个选项（逗号分隔）')
      return
    }
    await sendCommand({
      action: 'quiz_push_question',
      question: {
        prompt: questionPrompt,
        options: opts,
        correct_index: Math.min(correctIndex, opts.length - 1),
        time_limit_sec: 8,
      },
    })
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12, marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
        <h3>
          3. 现场游戏导播切场（当前：{game.active_game} / {game.phase}）
        </h3>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendCommand({ action: 'reset_to_idle' })}
          style={{ padding: '6px 14px', background: 'var(--bg-card)', color: '#fff' }}
        >
          切回 3D 星球抽奖主舞台
        </button>
      </div>

      {statusNotice && (
        <div style={{ fontSize: 13, color: 'var(--accent-gold)', marginBottom: 10 }}>
          {statusNotice}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14 }}>
        {/* 游戏1：一站到底 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            一站到底淘汰赛 (幸存 {game.survivor_count})
          </h4>
          <input
            style={{ width: '100%', marginBottom: 8 }}
            value={questionPrompt}
            onChange={(e) => setQuestionPrompt(e.target.value)}
            placeholder="题目内容"
          />
          <input
            style={{ width: '100%', marginBottom: 8 }}
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder="逗号分隔2~4个选项"
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <select
              value={correctIndex}
              onChange={(e) => setCorrectIndex(Number(e.target.value))}
            >
              <option value={0}>答案 A</option>
              <option value={1}>答案 B</option>
              <option value={2}>答案 C</option>
              <option value={3}>答案 D</option>
            </select>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePushQuiz()}
              style={{ flex: 1, padding: '8px 0', background: 'var(--accent-blue)', color: '#fff' }}
            >
              推送题目
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void sendCommand({ action: 'quiz_reveal_answer' })}
              style={{
                flex: 1,
                padding: '8px 0',
                background: 'var(--accent-green)',
                color: '#fff',
              }}
            >
              揭晓并淘汰
            </button>
          </div>
        </div>

        {/* 游戏2：红蓝大拔河 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            红蓝阵营大拔河 ({game.red_score} : {game.blue_score})
          </h4>
          <p style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 14 }}>
            全场手机左右滑屏或连击蓄力（200ms 削峰上报），结算后胜方全员自动获得双倍抽奖权重。
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              disabled={busy}
              onClick={() => void sendCommand({ action: 'tug_start', duration_sec: 30 })}
              style={{ flex: 1, padding: '10px 0', background: 'var(--accent-red)', color: '#fff' }}
            >
              开始拔河冲刺
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendCommand({ action: 'tug_finish', double_winner_camp_weight: true })
              }
              style={{
                flex: 1,
                padding: '10px 0',
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              吹哨结算加权
            </button>
          </div>
        </div>

        {/* 游戏3：星光弹幕墙与福袋雨 */}
        <div style={{ background: 'var(--bg-card)', padding: 12, borderRadius: 10 }}>
          <h4 style={{ color: 'var(--accent-gold)', marginBottom: 8 }}>
            星光弹幕墙 & 天降福袋雨
          </h4>
          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
            <input
              type="number"
              min={1}
              value={bagQuota}
              onChange={(e) => setBagQuota(Number(e.target.value) || 10)}
              style={{ width: 90 }}
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendCommand({ action: 'lucky_bag_start', bag_reward_quota: bagQuota })
              }
              style={{ flex: 1, padding: '8px 0', background: 'var(--accent-red)', color: '#fff' }}
            >
              撒福袋雨
            </button>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'freeze_barrage_draw' })}
            style={{
              width: '100%',
              padding: '10px 0',
              background: 'var(--accent-gold)',
              color: '#111827',
            }}
          >
            立即定格弹幕抽锦鲤
          </button>
        </div>
      </div>
    </div>
  )
}
