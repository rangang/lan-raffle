import { useEffect, useRef, useState } from 'react'
import { useRaffleController } from '../../hooks/use-raffle-controller'
import { requestJson } from '../../services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '../../types/domain'

interface RaffleControlPanelProps {
  prizes: PrizeTierItem[]
  winners: WinnerAdmin[]
  survivorIds: number[]
  snapshots: string[]
  onRefresh: () => Promise<void>
}

/**
 * 导播抽奖引擎控制、缺席作废即刻补抽、门店 6 位核销码验证与断电快照恢复面板
 * @param props 奖项进度、中奖记录、幸存者候选与快照列表
 * @returns 抽奖控场卡片
 */
export function RaffleControlPanel({
  prizes,
  winners,
  survivorIds,
  snapshots,
  onRefresh,
}: RaffleControlPanelProps) {
  const { drawing, createPrize, executeDraw, forfeitAndRedraw, redeemTicketCode } =
    useRaffleController(onRefresh)
  const [prizeName, setPrizeName] = useState<string>('一等奖')
  const [rewardDesc, setRewardDesc] = useState<string>('惊喜大奖')
  const [quota, setQuota] = useState<number>(3)
  const [theme, setTheme] = useState<VisualTheme>('sphere_3d')
  const [requireOnline, setRequireOnline] = useState<boolean>(false)
  const [onlySurvivors, setOnlySurvivors] = useState<boolean>(false)
  const [redeemInput, setRedeemInput] = useState<string>('')
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>(snapshots[0] || '')
  const [statusNotice, setStatusNotice] = useState<string>('')
  const [restoring, setRestoring] = useState<boolean>(false)
  const [forfeitingId, setForfeitingId] = useState<number | null>(null)
  const restoringLockRef = useRef<boolean>(false)
  const forfeitingLockRef = useRef<boolean>(false)

  // NOTE: 快照列表刷新时，若当前选中项已不在列表中，自动回退选中最新快照
  useEffect(() => {
    if (!selectedSnapshot || !snapshots.includes(selectedSnapshot)) {
      setSelectedSnapshot(snapshots[0] || '')
    }
  }, [snapshots, selectedSnapshot])

  const handleAddPrize = async () => {
    if (!prizeName.trim()) return
    setStatusNotice('')
    try {
      await createPrize({
        name: prizeName.trim(),
        reward_desc: rewardDesc.trim(),
        total_quota: quota,
        batch_size: 1,
        allow_repeat_win: false,
        visual_theme: theme,
      })
      setStatusNotice(`已新增奖项：${prizeName.trim()}`)
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '新增奖项失败')
    }
  }

  const handleDraw = async (prizeId: number) => {
    setStatusNotice('')
    // NOTE: 勾选仅抽幸存者但当前无幸存者时显式拦截，绝不静默回退全员抽奖
    if (onlySurvivors && survivorIds.length === 0) {
      setStatusNotice('当前没有一站到底幸存者，无法按幸存者池开奖')
      return
    }
    try {
      await executeDraw({
        prize_tier_id: prizeId,
        require_currently_online: requireOnline,
        candidate_participant_ids: onlySurvivors ? survivorIds : undefined,
      })
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '开奖失败')
    }
  }

  const handleForfeitAndRedraw = async (winRecordId: number) => {
    if (forfeitingLockRef.current) return
    const confirmed = window.confirm('确认将该中奖者标记为缺席作废，并立即补抽 1 人？')
    if (!confirmed) return
    forfeitingLockRef.current = true
    setForfeitingId(winRecordId)
    setStatusNotice('')
    try {
      const replacement = await forfeitAndRedraw(winRecordId, requireOnline)
      setStatusNotice(`已作废原记录并补抽：${replacement.display_name} (${replacement.lucky_number})`)
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '缺席作废并补抽失败')
    } finally {
      forfeitingLockRef.current = false
      setForfeitingId(null)
    }
  }

  const handleRedeem = async () => {
    if (!redeemInput.trim()) return
    setStatusNotice('')
    try {
      const res = await redeemTicketCode(redeemInput.trim())
      setStatusNotice(`核销成功：${res.display_name} (${res.prize_name})`)
      setRedeemInput('')
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '核销失败')
    }
  }

  const handleRestoreSnapshot = async () => {
    const snap = selectedSnapshot || snapshots[0]
    if (!snap || restoringLockRef.current) return
    const confirmed = window.confirm(
      `确认将全场数据回滚至快照 ${snap}？当前未备份进度将被覆盖。`,
    )
    if (!confirmed) return
    restoringLockRef.current = true
    setRestoring(true)
    setStatusNotice('')
    try {
      await requestJson('/api/v1/admin/snapshots/restore', {
        method: 'POST',
        body: JSON.stringify({ snapshot_name: snap }),
      })
      setStatusNotice(`已恢复至快照：${snap}`)
      await onRefresh()
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '恢复快照失败')
    } finally {
      restoringLockRef.current = false
      setRestoring(false)
    }
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12 }}>
      <h3 style={{ marginBottom: 12 }}>2. 奖项开奖、缺席补抽与防伪核销</h3>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr 1fr 80px 110px auto',
          gap: 8,
          marginBottom: 12,
        }}
      >
        <input value={prizeName} onChange={(e) => setPrizeName(e.target.value)} placeholder="奖项名" />
        <input
          value={rewardDesc}
          onChange={(e) => setRewardDesc(e.target.value)}
          placeholder="奖品描述"
        />
        <input
          type="number"
          min={1}
          value={quota}
          onChange={(e) => setQuota(Number(e.target.value) || 1)}
        />
        <select value={theme} onChange={(e) => setTheme(e.target.value as VisualTheme)}>
          <option value="sphere_3d">3D星球</option>
          <option value="lucky_wheel">大转盘</option>
        </select>
        <button
          type="button"
          onClick={() => void handleAddPrize()}
          style={{ padding: '0 14px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          新增
        </button>
      </div>

      <div style={{ display: 'flex', gap: 16, fontSize: 13, marginBottom: 12 }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={requireOnline}
            onChange={(e) => setRequireOnline(e.target.checked)}
          />
          仅抽当前实时在线手机（默认关闭以保护锁屏观众）
        </label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <input
            type="checkbox"
            checked={onlySurvivors}
            onChange={(e) => setOnlySurvivors(e.target.checked)}
          />
          仅从一站到底幸存者 ({survivorIds.length} 人) 中抽取
        </label>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 14 }}>
        {prizes.map((tier) => (
          <div
            key={tier.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '8px 12px',
              background: 'var(--bg-card)',
              borderRadius: 8,
            }}
          >
            <span>
              <strong>{tier.name}</strong> ({tier.reward_desc}) · 进度 {tier.drawn_count}/
              {tier.total_quota}
            </span>
            <button
              type="button"
              disabled={drawing || tier.drawn_count >= tier.total_quota}
              onClick={() => void handleDraw(tier.id)}
              style={{
                padding: '6px 14px',
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              立即开奖
            </button>
          </div>
        ))}
      </div>

      {/* 门店 6 位核销码与快照秒级恢复 */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <input
          value={redeemInput}
          maxLength={6}
          onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
          placeholder="输入6位核销码验证"
          style={{ width: 170 }}
        />
        <button
          type="button"
          onClick={() => void handleRedeem()}
          style={{ padding: '8px 12px', background: 'var(--accent-green)', color: '#fff' }}
        >
          核销领奖
        </button>

        <select
          value={selectedSnapshot}
          onChange={(e) => setSelectedSnapshot(e.target.value)}
          style={{ flex: 1 }}
        >
          {snapshots.map((snap) => (
            <option key={snap} value={snap}>
              {snap}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={restoring || snapshots.length === 0}
          onClick={() => void handleRestoreSnapshot()}
          style={{ padding: '8px 12px', background: 'var(--bg-card)', color: '#fff' }}
        >
          {restoring ? '恢复中...' : '恢复快照'}
        </button>
      </div>

      {statusNotice && (
        <div style={{ fontSize: 13, color: 'var(--accent-gold)', marginBottom: 10 }}>
          {statusNotice}
        </div>
      )}

      <div style={{ maxHeight: 180, overflowY: 'auto', fontSize: 13 }}>
        {winners.map((win) => (
          <div
            key={win.win_record_id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              padding: '6px 0',
              borderBottom: '1px solid var(--border-subtle)',
            }}
          >
            <span>
              [{win.prize_name}] <strong>{win.display_name}</strong> ({win.lucky_number}) · 核销码{' '}
              <code>{win.redemption_code}</code> · {win.status}
            </span>
            {win.status === 'valid' && (
              <button
                type="button"
                disabled={forfeitingId !== null}
                onClick={() => void handleForfeitAndRedraw(win.win_record_id)}
                style={{ padding: '3px 8px', background: 'var(--accent-red)', color: '#fff' }}
              >
                {forfeitingId === win.win_record_id ? '补抽中...' : '缺席作废并补抽1人'}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
