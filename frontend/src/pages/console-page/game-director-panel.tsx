import { type ChangeEvent, useRef, useState } from 'react'
import { requestJson, uploadMediaAsset } from '../../services/api-client'
import type { StageGameState } from '../../types/domain'
import { getGamePhaseLabel, getGameTypeLabel } from '../../utils/labels'

interface GameDirectorPanelProps {
  game: StageGameState
  onRefresh: () => Promise<void>
}

interface MosaicPreset {
  label: string
  prompt: string
  optionsText: string
  correctIndex: number
}

type MosaicPuzzleKey = 'coffee' | 'rocket' | 'guitar' | 'diamond'

const MOSAIC_PRESETS: Record<MosaicPuzzleKey, MosaicPreset> = {
  coffee: {
    label: '拿铁咖啡',
    prompt: '猜猜大屏马赛克里是什么饮品？',
    optionsText: '拿铁咖啡,冰美式,珍珠奶茶,热巧克力',
    correctIndex: 0,
  },
  rocket: {
    label: '航天火箭',
    prompt: '猜猜大屏马赛克里正在升空的是？',
    optionsText: '热气球,航天火箭,客机,无人机',
    correctIndex: 1,
  },
  guitar: {
    label: '古典吉他',
    prompt: '猜猜大屏马赛克里是什么乐器？',
    optionsText: '小提琴,三角钢琴,古典吉他,萨克斯',
    correctIndex: 2,
  },
  diamond: {
    label: '玫瑰金钻石',
    prompt: '猜猜大屏马赛克里闪耀的是什么？',
    optionsText: '黄金元宝,珍珠项链,翡翠玉佩,玫瑰金钻石',
    correctIndex: 3,
  },
}

/**
 * 六大千人互动游戏导播切场面板（含第一阶段 MVP 与第二阶段进阶游戏，带同步防重入锁）
 * @param props 当前游戏状态与刷新回调
 * @returns 游戏导播面板
 */
export function GameDirectorPanel({ game, onRefresh }: GameDirectorPanelProps) {
  const [questionPrompt, setQuestionPrompt] = useState<string>('公司成立于哪一年？')
  const [optionsText, setOptionsText] = useState<string>('2018年,2020年,2022年,2024年')
  const [correctIndex, setCorrectIndex] = useState<number>(1)
  const [bagQuota, setBagQuota] = useState<number>(20)

  // 第二阶段：疯狂数钞票状态
  const [qualifyTopN, setQualifyTopN] = useState<number>(10)
  const [cashFinalsOnly, setCashFinalsOnly] = useState<boolean>(false)

  // 第二阶段：心有灵犀多数派状态
  const [majorityPrompt, setMajorityPrompt] = useState<string>('聚餐桌上最快被抢光的是哪道菜？')
  const [majorityOptionsText, setMajorityOptionsText] = useState<string>('烤鸭,酸菜鱼,小龙虾,红烧肉')

  // 第二阶段：马赛克大揭秘状态
  const [mosaicPuzzleKey, setMosaicPuzzleKey] = useState<MosaicPuzzleKey>('coffee')
  const [mosaicPrompt, setMosaicPrompt] = useState<string>(MOSAIC_PRESETS.coffee.prompt)
  const [mosaicOptionsText, setMosaicOptionsText] = useState<string>(MOSAIC_PRESETS.coffee.optionsText)
  const [mosaicCorrectIndex, setMosaicCorrectIndex] = useState<number>(MOSAIC_PRESETS.coffee.correctIndex)
  const [mosaicImageUrl, setMosaicImageUrl] = useState<string>('')
  const [uploadingMosaic, setUploadingMosaic] = useState<boolean>(false)
  const mosaicFileInputRef = useRef<HTMLInputElement | null>(null)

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

  const handleStartCashRush = async () => {
    if (cashFinalsOnly && game.cash_finalist_ids.length === 0) {
      setCommandMsg('当前尚无已晋级决赛名单，请先取消勾选并完成一轮初赛晋级')
      return
    }
    await sendCommand(
      {
        action: 'cash_start',
        cash_finals_only: cashFinalsOnly,
      },
      cashFinalsOnly ? '已开启决赛圈疯狂数钞冲刺' : '已开启全场疯狂数钞冲刺',
    )
  }

  const handleFinishCashRush = async () => {
    const safeTopN = Math.max(1, Math.min(500, Math.floor(qualifyTopN) || 10))
    await sendCommand(
      {
        action: 'cash_finish',
        qualify_top_n: safeTopN,
      },
      `已吹哨结算数钞榜，前 ${safeTopN} 名晋级决赛名单`,
    )
  }

  const handlePushMajorityTopic = async () => {
    const trimmedPrompt = majorityPrompt.trim()
    if (!trimmedPrompt) {
      setCommandMsg('请填写灵魂拷问或节目名称')
      return
    }
    const opts = majorityOptionsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)
    if (opts.length < 2) {
      setCommandMsg('心有灵犀请至少填写 2 个逗号分隔的选项（最多 6 个）')
      return
    }
    await sendCommand(
      {
        action: 'majority_push_topic',
        majority_topic: {
          prompt: trimmedPrompt,
          options: opts,
        },
      },
      '已发起全场多数派默契投票',
    )
  }

  const handleSelectMosaicPuzzle = (key: MosaicPuzzleKey) => {
    setMosaicPuzzleKey(key)
    const preset = MOSAIC_PRESETS[key]
    setMosaicPrompt(preset.prompt)
    setMosaicOptionsText(preset.optionsText)
    setMosaicCorrectIndex(preset.correctIndex)
  }

  const handleUploadMosaicImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingMosaic(true)
    setCommandMsg('')
    try {
      const uploaded = await uploadMediaAsset(file, 'image')
      setMosaicImageUrl(uploaded.url)
      setCommandMsg(`已上传马赛克猜图照片：${uploaded.filename}`)
    } catch (err) {
      setCommandMsg(err instanceof Error ? err.message : '上传自定义猜图照片失败')
    } finally {
      setUploadingMosaic(false)
    }
  }

  const handleStartMosaic = async () => {
    const opts = mosaicOptionsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4)
    if (opts.length < 2) {
      setCommandMsg('马赛克猜图请至少填写 2 个逗号分隔的选项（最多 4 个）')
      return
    }
    await sendCommand(
      {
        action: 'mosaic_start',
        mosaic_puzzle: {
          prompt: mosaicPrompt.trim() || '猜猜大屏上是什么？',
          puzzle_key: mosaicPuzzleKey,
          image_url: mosaicImageUrl || null,
          options: opts,
          correct_index: Math.min(mosaicCorrectIndex, opts.length - 1),
          duration_sec: 15,
        },
      },
      '已开始 15s 马赛克逐级清晰揭秘',
    )
  }

  const majorityTotalVotes = Object.values(game.majority_counts || {}).reduce(
    (sum, count) => sum + count,
    0,
  )

  const handleResetGameToIdle = async () => {
    if (!window.confirm('确认清空当前互动积分与局内状态，并重置舞台为空闲待机？')) {
      return
    }
    await sendCommand({ action: 'reset_to_idle' }, '已清空互动积分并重置舞台为空闲状态')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        <div style={{ fontWeight: 700, color: 'var(--primary)' }}>
          当前舞台状态：
          <span>
            {getGameTypeLabel(game.active_game)} · {getGamePhaseLabel(game.phase)}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'reset_to_idle' }, '已切回 3D 星球主舞台')}
            className="btn btn-secondary"
          >
            切回 3D 星河抽奖主舞台
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResetGameToIdle()}
            className="btn btn-danger"
          >
            清空积分 / 重置为空闲
          </button>
        </div>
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

      {/* 游戏 4：疯狂数钞票 · 迎财神冲刺 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <strong>4. 疯狂数钞票 · 迎财神冲刺</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            累计 {game.cash_total} 张 · 决赛池 {game.cash_finalist_ids.length} 人
          </span>
        </div>
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 12,
            alignItems: 'center',
            marginBottom: 10,
            fontSize: 12,
            color: 'var(--on-surface-variant)',
          }}
        >
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <span>晋级名额</span>
            <input
              type="number"
              min={1}
              max={500}
              value={qualifyTopN}
              onChange={(e) => setQualifyTopN(Number(e.target.value) || 10)}
              style={{ width: 78 }}
            />
          </label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={cashFinalsOnly}
              onChange={(e) => setCashFinalsOnly(e.target.checked)}
            />
            仅限已晋级决赛名单参与（当前 {game.cash_finalist_ids.length} 人）
          </label>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartCashRush()}
            className="btn btn-secondary"
          >
            开始数钞冲刺
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleFinishCashRush()}
            className="btn btn-primary"
          >
            吹哨结算并晋级
          </button>
        </div>
      </div>

      {/* 游戏 5：心有灵犀 · 多数派默契挑战 & 节目打分器 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <strong>5. 心有灵犀 · 多数派默契挑战 &amp; 节目打分器</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            已收集 {majorityTotalVotes} 票
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
          <input
            value={majorityPrompt}
            onChange={(e) => setMajorityPrompt(e.target.value)}
            placeholder="灵魂拷问或节目名称"
          />
          <input
            value={majorityOptionsText}
            onChange={(e) => setMajorityOptionsText(e.target.value)}
            placeholder="逗号分隔 2~6 个选项"
          />
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePushMajorityTopic()}
            className="btn btn-secondary"
          >
            发起全场投票
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void sendCommand({ action: 'majority_reveal' }, '已揭晓多数派赢家与全场显眼包')
            }
            className="btn btn-primary"
          >
            揭晓多数派与显眼包
          </button>
        </div>
      </div>

      {/* 游戏 6：马赛克大揭秘 · 猜图王 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 10 }}>
          <strong>6. 马赛克大揭秘 · 猜图王</strong>
          <span className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
            清晰度 {Math.round((game.mosaic_progress || 0) * 100)}%
          </span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '150px 1fr', gap: 8, marginBottom: 8 }}>
          <select
            value={mosaicPuzzleKey}
            onChange={(e) => handleSelectMosaicPuzzle(e.target.value as MosaicPuzzleKey)}
          >
            <option value="coffee">拿铁咖啡</option>
            <option value="rocket">航天火箭</option>
            <option value="guitar">古典吉他</option>
            <option value="diamond">玫瑰金钻石</option>
          </select>
          <input
            value={mosaicPrompt}
            onChange={(e) => setMosaicPrompt(e.target.value)}
            placeholder="猜图题目提示"
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: 8, marginBottom: 10 }}>
          <input
            value={mosaicOptionsText}
            onChange={(e) => setMosaicOptionsText(e.target.value)}
            placeholder="逗号分隔 2~4 个选项"
          />
          <select
            value={mosaicCorrectIndex}
            onChange={(e) => setMosaicCorrectIndex(Number(e.target.value))}
          >
            <option value={0}>正确答案 A</option>
            <option value={1}>正确答案 B</option>
            <option value={2}>正确答案 C</option>
            <option value={3}>正确答案 D</option>
          </select>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
            marginBottom: 10,
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(20, 7, 11, 0.45)',
            border: '1px solid rgba(74, 35, 45, 0.5)',
            fontSize: 12,
          }}
        >
          <input
            ref={mosaicFileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleUploadMosaicImage(e)}
            style={{ display: 'none' }}
          />
          <button
            type="button"
            disabled={busy || uploadingMosaic}
            onClick={() => mosaicFileInputRef.current?.click()}
            className="btn btn-secondary"
            style={{ padding: '6px 12px', fontSize: 12 }}
          >
            {uploadingMosaic
              ? '照片上传中...'
              : mosaicImageUrl
                ? '更换自定义猜图照片'
                : '上传自定义猜图照片'}
          </button>
          {mosaicImageUrl ? (
            <>
              <img
                src={mosaicImageUrl}
                alt="马赛克自定义猜图预览"
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 6,
                  objectFit: 'cover',
                  border: '1px solid rgba(243, 198, 182, 0.45)',
                }}
              />
              <span style={{ color: 'var(--secondary)' }}>已启用自定义照片（将覆盖内置谜题）</span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setMosaicImageUrl('')}
                className="btn btn-ghost"
                style={{ padding: '4px 10px', fontSize: 12, marginLeft: 'auto' }}
              >
                改用内置谜题
              </button>
            </>
          ) : (
            <span style={{ color: 'var(--on-surface-variant)' }}>
              未上传照片时自动使用上方选中的内置矢量谜题（支持上传团队合影或趣味照片）
            </span>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartMosaic()}
            className="btn btn-secondary"
          >
            开始 15s 逐级清晰揭秘
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void sendCommand(
                { action: 'mosaic_reveal_answer' },
                '已公布高清原图答案与最快猜对榜',
              )
            }
            className="btn btn-primary"
          >
            公布高清原图答案
          </button>
        </div>
      </div>
    </div>
  )
}
