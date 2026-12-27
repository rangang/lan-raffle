import { useRef, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { StageGameState } from '../../types/domain'

interface GameDirectorPanelProps {
  game: StageGameState
  onRefresh: () => Promise<void>
}

/**
 * 三大王牌千人互动游戏导播切场面板（带同步防重入锁）
 * @param props 当前游戏状态与刷新回调
 * @returns 游戏导播面板
 */
export function GameDirectorPanel({ game, onRefresh }: GameDirectorPanelProps) {
  const [questionPrompt, setQuestionPrompt] = useState<string>('公司成立于哪一年？')
  const [optionsText, setOptionsText] = useState<string>('2018年,2020年,2022年,2024年')
  const [correctIndex, setCorrectIndex] = useState<number>(1)
  const [bagQuota, setBagQuota] = useState<number>(20)
  const [commandMsg, setCommandMsg] = useState<string>('')
  const [busy, setBusy] = useState<boolean>(false)
  const busyRef = useRef<boolean>(false)

  const sendCommand = async (body: Record<string, unknown>, successText: string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setCommandMsg('')
    try {
      await requestJson('/api/v1/admin/game/command', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      setCommandMsg(successText)
      await onRefresh()
    } catch (err) {
      setCommandMsg(err instanceof Error ? err.message : '游戏指令执行失败')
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
      setCommandMsg('请至少填写 2 个逗号分隔的选项')
      return
    }
    await sendCommand(
      {
        action: 'quiz_push_question',
        question: {
          prompt: questionPrompt,
          options: opts,
          correct_index: Math.min(correctIndex, opts.length - 1),
          time_limit_sec: 8,
        },
      },
      '已推送题目至大屏与全场手机',
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontWeight: 700, color: 'var(--primary)' }}>
          当前舞台状态：<span className="mono">{game.active_game} / {game.phase}</span>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={() => void sendCommand({ action: 'reset_to_idle' }, '已切回 3D 星球主舞台')}
          className="btn btn-secondary"
        >
          切回 3D 星河抽奖主舞台
        </button>
      </div>

      {commandMsg && (
        <div style={{ fontSize: 13, color: 'var(--secondary)' }}>{commandMsg}</div>
      )}

      {/* 游戏 1：一站到底 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <strong>1. 一站到底 · 千人极限淘汰赛</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            当前幸存 {game.survivor_count} 人
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <input
            value={questionPrompt}
            onChange={(e) => setQuestionPrompt(e.target.value)}
            placeholder="题目内容"
          />
          <input
            value={optionsText}
            onChange={(e) => setOptionsText(e.target.value)}
            placeholder="逗号分隔 2~4 个选项"
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <select value={correctIndex} onChange={(e) => setCorrectIndex(Number(e.target.value))}>
            <option value={0}>正确答案 A</option>
            <option value={1}>正确答案 B</option>
            <option value={2}>正确答案 C</option>
            <option value={3}>正确答案 D</option>
          </select>
          <button type="button" disabled={busy} onClick={() => void handlePushQuiz()} className="btn btn-secondary">
            推送题目
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'quiz_reveal_answer' }, '已揭晓答案并淘汰未答对观众')}
            className="btn btn-primary"
          >
            揭晓并淘汰
          </button>
        </div>
      </div>

      {/* 游戏 2：红蓝阵营大拔河 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8 }}>
          <strong>2. 红蓝阵营大拔河</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            红方 {game.red_score} : 蓝方 {game.blue_score}
          </span>
        </div>
        <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginBottom: 12 }}>
          手机端 200ms 聚合上报无陀螺仪连击，吹哨结算后胜方全员自动获得双倍抽奖权重。
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'tug_start', duration_sec: 30 }, '红蓝大拔河已鸣哨开赛')}
            className="btn btn-secondary"
          >
            开始 30s 拔河冲刺
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void sendCommand(
                { action: 'tug_finish', double_winner_camp_weight: true },
                '拔河已结算，胜方全员解锁双倍抽奖权重',
              )
            }
            className="btn btn-primary"
          >
            吹哨结算并加权
          </button>
        </div>
      </div>

      {/* 游戏 3：星光弹幕墙与天降福袋雨 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <strong>3. 星光弹幕墙 &amp; 天降福袋雨</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            剩余福袋 {game.remaining_lucky_bags} 个
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            type="number"
            min={1}
            value={bagQuota}
            onChange={(e) => setBagQuota(Number(e.target.value) || 10)}
            style={{ width: 92 }}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void sendCommand(
                { action: 'lucky_bag_start', bag_reward_quota: bagQuota },
                `已开启 ${bagQuota} 份天降福袋雨`,
              )
            }
            className="btn btn-secondary"
          >
            撒福袋雨
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'freeze_barrage_draw' }, '已定格幸运弹幕锦鲤')}
            className="btn btn-primary"
          >
            定格弹幕抽锦鲤
          </button>
        </div>
      </div>
    </div>
  )
}
