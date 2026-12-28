import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { useRaffleController } from '../../hooks/use-raffle-controller'
import { requestJson, uploadMediaAsset } from '../../services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '../../types/domain'
import { getVisualThemeLabel, getWinnerStatusLabel } from '../../utils/labels'

interface RaffleControlPanelProps {
  prizes: PrizeTierItem[]
  winners: WinnerAdmin[]
  survivorIds: number[]
  snapshots: string[]
  mode?: 'raffle' | 'safety'
  onRefresh: () => Promise<void>
}

interface ParsedQuotaResult {
  totalQuota: number
  batchSize: number
  error: string | null
}

/**
 * 校验奖项总名额与单次抽取人数草稿文本：必须为正整数且单次抽取人数不得超过总名额
 * @param quotaDraft 总名额字符串草稿
 * @param batchDraft 单次抽取人数字符串草稿
 * @returns 校验结果与解析后的正整数
 */
function validatePrizeQuotaDrafts(quotaDraft: string, batchDraft: string): ParsedQuotaResult {
  const trimmedQuota = quotaDraft.trim()
  const trimmedBatch = batchDraft.trim()
  if (!/^[1-9]\d*$/.test(trimmedQuota)) {
    return { totalQuota: 0, batchSize: 0, error: '总名额必须为大于 0 的正整数' }
  }
  if (!/^[1-9]\d*$/.test(trimmedBatch)) {
    return { totalQuota: 0, batchSize: 0, error: '单次抽取人数必须为大于 0 的正整数' }
  }
  const totalQuota = Number.parseInt(trimmedQuota, 10)
  const batchSize = Number.parseInt(trimmedBatch, 10)
  if (batchSize > totalQuota) {
    return { totalQuota, batchSize, error: '单次抽取人数不能大于奖项总名额' }
  }
  return { totalQuota, batchSize, error: null }
}

/**
 * 导播奖项开奖、缺席作废即刻补抽、门店 6 位核销码验证与断电快照秒级恢复面板
 * @param props 奖项进度、中奖记录、幸存者候选、显示子模式与快照列表
 * @returns 抽奖或核销快照控制面板
 */
export function RaffleControlPanel({
  prizes,
  winners,
  survivorIds,
  snapshots,
  mode = 'raffle',
  onRefresh,
}: RaffleControlPanelProps) {
  const {
    drawing,
    createPrize,
    updatePrize,
    deletePrize,
    executeDraw,
    forfeitAndRedraw,
    redeemTicketCode,
  } = useRaffleController(onRefresh)
  const [prizeName, setPrizeName] = useState<string>('特等奖')
  const [rewardDesc, setRewardDesc] = useState<string>('旗舰笔记本电脑')
  const [quotaDraft, setQuotaDraft] = useState<string>('3')
  const [batchSizeDraft, setBatchSizeDraft] = useState<string>('1')
  const [quotaValidationError, setQuotaValidationError] = useState<string>('')
  const [targetGroup, setTargetGroup] = useState<string>('')
  const [allowRepeatWin, setAllowRepeatWin] = useState<boolean>(false)
  const [prizeImageUrl, setPrizeImageUrl] = useState<string>('')
  const [uploadingPrizeImage, setUploadingPrizeImage] = useState<boolean>(false)
  const [theme, setTheme] = useState<VisualTheme>('sphere_3d')

  // 行内编辑奖项草稿状态
  const [editingPrizeId, setEditingPrizeId] = useState<number | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [editRewardDesc, setEditRewardDesc] = useState<string>('')
  const [editQuotaDraft, setEditQuotaDraft] = useState<string>('')
  const [editBatchSizeDraft, setEditBatchSizeDraft] = useState<string>('')
  const [editValidationError, setEditValidationError] = useState<string>('')
  const [editTargetGroup, setEditTargetGroup] = useState<string>('')
  const [editAllowRepeatWin, setEditAllowRepeatWin] = useState<boolean>(false)
  const [editTheme, setEditTheme] = useState<VisualTheme>('sphere_3d')
  const [editImageUrl, setEditImageUrl] = useState<string>('')
  const [uploadingEditImage, setUploadingEditImage] = useState<boolean>(false)
  const [savingEdit, setSavingEdit] = useState<boolean>(false)
  const [deletingPrizeId, setDeletingPrizeId] = useState<number | null>(null)
  const editImageInputRef = useRef<HTMLInputElement | null>(null)

  const [requireOnline, setRequireOnline] = useState<boolean>(false)
  const [onlySurvivors, setOnlySurvivors] = useState<boolean>(false)
  const [redeemInput, setRedeemInput] = useState<string>('')
  const [redeemSearch, setRedeemSearch] = useState<string>('')
  const [redeemingCode, setRedeemingCode] = useState<string | null>(null)
  const [confirmRedeemCode, setConfirmRedeemCode] = useState<string | null>(null)
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>(snapshots[0] || '')
  const [statusNotice, setStatusNotice] = useState<string>('')
  const [statusIsError, setStatusIsError] = useState<boolean>(false)
  const [restoring, setRestoring] = useState<boolean>(false)
  const [forfeitingId, setForfeitingId] = useState<number | null>(null)
  const prizeImageInputRef = useRef<HTMLInputElement | null>(null)
  const restoringLockRef = useRef<boolean>(false)
  const forfeitingLockRef = useRef<boolean>(false)
  const redeemingLockRef = useRef<boolean>(false)

  // 计算核销台进度统计与过滤后的中奖记录（待核销优先排在前面）
  const redemptionStats = useMemo(() => {
    let pendingCount = 0
    let redeemedCount = 0
    for (const win of winners) {
      if (win.status === 'valid') pendingCount += 1
      else if (win.status === 'redeemed') redeemedCount += 1
    }
    const activeTotal = pendingCount + redeemedCount
    const progressPercent = activeTotal > 0 ? Math.round((redeemedCount / activeTotal) * 100) : 0
    return {
      pendingCount,
      redeemedCount,
      activeTotal,
      progressPercent,
    }
  }, [winners])

  const filteredRedeemWinners = useMemo(() => {
    const keyword = redeemSearch.trim().toLowerCase()
    const activeWinners = winners.filter(
      (win) => win.status === 'valid' || win.status === 'redeemed',
    )
    const matched = keyword
      ? activeWinners.filter(
          (win) =>
            win.display_name.toLowerCase().includes(keyword) ||
            win.lucky_number.toLowerCase().includes(keyword) ||
            win.redemption_code.toLowerCase().includes(keyword) ||
            win.prize_name.toLowerCase().includes(keyword),
        )
      : activeWinners
    return [...matched].sort((a, b) => {
      if (a.status === b.status) return b.win_record_id - a.win_record_id
      return a.status === 'valid' ? -1 : 1
    })
  }, [winners, redeemSearch])

  useEffect(() => {
    if (!selectedSnapshot || !snapshots.includes(selectedSnapshot)) {
      setSelectedSnapshot(snapshots[0] || '')
    }
  }, [snapshots, selectedSnapshot])

  const handleUploadPrizeImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingPrizeImage(true)
    setStatusNotice('')
    try {
      const uploaded = await uploadMediaAsset(file, 'image')
      setPrizeImageUrl(uploaded.url)
      setStatusNotice(`已上传奖品实物图：${uploaded.filename}`)
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '上传奖品实物图失败')
    } finally {
      setUploadingPrizeImage(false)
    }
  }

  const handleAddPrize = async () => {
    if (!prizeName.trim()) {
      setStatusIsError(true)
      setStatusNotice('请输入奖项名称')
      return
    }
    const parsed = validatePrizeQuotaDrafts(quotaDraft, batchSizeDraft)
    if (parsed.error) {
      setQuotaValidationError(parsed.error)
      setStatusIsError(true)
      setStatusNotice(parsed.error)
      return
    }
    setQuotaValidationError('')
    setStatusIsError(false)
    setStatusNotice('')
    try {
      await createPrize({
        name: prizeName.trim(),
        reward_desc: rewardDesc.trim(),
        total_quota: parsed.totalQuota,
        batch_size: parsed.batchSize,
        allow_repeat_win: allowRepeatWin,
        target_group: targetGroup.trim() || undefined,
        visual_theme: theme,
        image_url: prizeImageUrl || null,
      })
      setPrizeImageUrl('')
      setStatusIsError(false)
      setStatusNotice(`已新增奖项：${prizeName.trim()}`)
    } catch (err) {
      setStatusIsError(true)
      setStatusNotice(err instanceof Error ? err.message : '新增奖项失败')
    }
  }

  const handleStartEditPrize = (tier: PrizeTierItem) => {
    setEditingPrizeId(tier.id)
    setEditName(tier.name)
    setEditRewardDesc(tier.reward_desc)
    setEditQuotaDraft(String(tier.total_quota))
    setEditBatchSizeDraft(String(tier.batch_size))
    setEditValidationError('')
    setEditTargetGroup(tier.target_group || '')
    setEditAllowRepeatWin(tier.allow_repeat_win)
    setEditTheme(tier.visual_theme)
    setEditImageUrl(tier.image_url || '')
  }

  const handleCancelEditPrize = () => {
    setEditingPrizeId(null)
    setEditValidationError('')
  }

  const handleUploadEditPrizeImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingEditImage(true)
    setStatusIsError(false)
    setStatusNotice('')
    try {
      const uploaded = await uploadMediaAsset(file, 'image')
      setEditImageUrl(uploaded.url)
      setStatusNotice(`已上传奖品实物图：${uploaded.filename}`)
    } catch (err) {
      setStatusIsError(true)
      setStatusNotice(err instanceof Error ? err.message : '上传奖品实物图失败')
    } finally {
      setUploadingEditImage(false)
    }
  }

  const handleSaveEditPrize = async (tier: PrizeTierItem) => {
    if (savingEdit) return
    if (!editName.trim()) {
      setEditValidationError('奖项名称不能为空')
      return
    }
    const parsed = validatePrizeQuotaDrafts(editQuotaDraft, editBatchSizeDraft)
    if (parsed.error) {
      setEditValidationError(parsed.error)
      return
    }
    if (parsed.totalQuota < tier.drawn_count) {
      setEditValidationError(`总名额不能小于已抽出人数（${tier.drawn_count} 人）`)
      return
    }
    setSavingEdit(true)
    setEditValidationError('')
    setStatusIsError(false)
    setStatusNotice('')
    try {
      await updatePrize(tier.id, {
        name: editName.trim(),
        reward_desc: editRewardDesc.trim(),
        total_quota: parsed.totalQuota,
        batch_size: parsed.batchSize,
        allow_repeat_win: editAllowRepeatWin,
        target_group: editTargetGroup.trim() || null,
        visual_theme: editTheme,
        image_url: editImageUrl || null,
      })
      setEditingPrizeId(null)
      setStatusIsError(false)
      setStatusNotice(`已保存奖项修改：${editName.trim()}`)
    } catch (err) {
      const message = err instanceof Error ? err.message : '修改奖项失败'
      setEditValidationError(message)
      setStatusIsError(true)
      setStatusNotice(message)
    } finally {
      setSavingEdit(false)
    }
  }

  const handleDeletePrize = async (tier: PrizeTierItem) => {
    if (deletingPrizeId !== null) return
    if (!window.confirm(`确认删除奖项「${tier.name}」？此操作不可撤销。`)) {
      return
    }
    setDeletingPrizeId(tier.id)
    setStatusIsError(false)
    setStatusNotice('')
    try {
      await deletePrize(tier.id)
      if (editingPrizeId === tier.id) {
        setEditingPrizeId(null)
      }
      setStatusIsError(false)
      setStatusNotice(`已删除奖项：${tier.name}`)
    } catch (err) {
      setStatusIsError(true)
      setStatusNotice(err instanceof Error ? err.message : '删除奖项失败')
    } finally {
      setDeletingPrizeId(null)
    }
  }

  const handleDraw = async (prizeId: number) => {
    setStatusNotice('')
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
    if (!window.confirm('确认将该中奖者标记为缺席作废，并立即补抽 1 人？')) {
      return
    }
    forfeitingLockRef.current = true
    setForfeitingId(winRecordId)
    setStatusNotice('')
    try {
      const replacement = await forfeitAndRedraw(winRecordId, requireOnline)
      setStatusNotice(`已补抽新中奖者：${replacement.display_name} (${replacement.lucky_number})`)
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '作废补抽失败')
    } finally {
      forfeitingLockRef.current = false
      setForfeitingId(null)
    }
  }

  const handleRedeemCode = async (rawCode: string, clearInput: boolean) => {
    const normalized = rawCode.trim().toUpperCase()
    if (!normalized || redeemingLockRef.current) return
    redeemingLockRef.current = true
    setRedeemingCode(normalized)
    setStatusNotice('')
    try {
      const res = await redeemTicketCode(normalized)
      setStatusIsError(false)
      setStatusNotice(`核销成功：${res.display_name} (${res.prize_name})，手机端已实时翻转`)
      setConfirmRedeemCode(null)
      if (clearInput) {
        setRedeemInput('')
      }
    } catch (err) {
      setStatusIsError(true)
      setStatusNotice(err instanceof Error ? err.message : '核销失败')
    } finally {
      redeemingLockRef.current = false
      setRedeemingCode(null)
    }
  }

  const handleRedeem = async () => {
    await handleRedeemCode(redeemInput, true)
  }

  const handleRestoreSnapshot = async () => {
    if (restoringLockRef.current) return
    const snap = selectedSnapshot || snapshots[0]
    if (!snap) return
    if (!window.confirm(`确认将全场数据回滚至快照 ${snap}？当前未备份进度将被覆盖。`)) {
      return
    }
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

  if (mode === 'safety') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: 10,
            }}
          >
            <div style={{ fontWeight: 700, color: 'var(--primary)' }}>
              门店 / 领奖台 6 位防伪码核销
            </div>
            <div className="mono" style={{ fontSize: 12, color: 'var(--secondary)' }}>
              待核销 {redemptionStats.pendingCount} · 已核销 {redemptionStats.redeemedCount} / 总中奖{' '}
              {redemptionStats.activeTotal}
            </div>
          </div>

          {/* 核销进度统计条 */}
          <div style={{ marginBottom: 14 }}>
            <div
              style={{
                height: 8,
                borderRadius: 999,
                background: 'rgba(74, 35, 45, 0.7)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${redemptionStats.progressPercent}%`,
                  height: '100%',
                  background: 'linear-gradient(90deg, var(--primary), var(--secondary))',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 11,
                color: 'var(--on-surface-variant)',
                marginTop: 4,
              }}
            >
              <span>有效待核销 {redemptionStats.pendingCount} 人</span>
              <span className="mono">核销进度 {redemptionStats.progressPercent}%</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
            <input
              className="mono"
              value={redeemInput}
              maxLength={6}
              onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
              placeholder="输入 6 位核销码"
              style={{ width: 200 }}
            />
            <button
              type="button"
              disabled={redeemingCode !== null}
              onClick={() => void handleRedeem()}
              className="btn btn-primary"
            >
              {redeemingCode !== null ? '核销中...' : '验证并核销领奖'}
            </button>
          </div>

          {/* 快捷搜索过滤与一键核销列表 */}
          <div style={{ borderTop: '1px solid rgba(74, 35, 45, 0.55)', paddingTop: 12 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
              <input
                value={redeemSearch}
                onChange={(e) => setRedeemSearch(e.target.value)}
                placeholder="快捷搜索：输入姓名、幸运编号或 6 位核销码"
                style={{ flex: 1 }}
              />
              {redeemSearch && (
                <button
                  type="button"
                  onClick={() => setRedeemSearch('')}
                  className="btn btn-secondary"
                  style={{ padding: '6px 12px', fontSize: 12 }}
                >
                  清空
                </button>
              )}
            </div>

            <div style={{ maxHeight: 220, overflowY: 'auto' }}>
              {filteredRedeemWinners.length === 0 ? (
                <div
                  style={{
                    padding: '14px 0',
                    textAlign: 'center',
                    fontSize: 12,
                    color: 'var(--on-surface-variant)',
                  }}
                >
                  {redemptionStats.activeTotal === 0
                    ? '本场暂无中奖核销记录'
                    : '未匹配到符合条件的中奖记录'}
                </div>
              ) : (
                filteredRedeemWinners.map((win) => (
                  <div
                    key={win.win_record_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 0',
                      borderBottom: '1px solid rgba(74, 35, 45, 0.45)',
                      fontSize: 13,
                      gap: 10,
                    }}
                  >
                    <div>
                      <strong style={{ color: 'var(--primary)' }}>[{win.prize_name}]</strong>{' '}
                      <span>{win.display_name}</span>{' '}
                      <span className="mono" style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                        {win.lucky_number} · 核销码 {win.redemption_code}
                      </span>
                    </div>
                    {win.status === 'valid' ? (
                      confirmRedeemCode === win.redemption_code ? (
                        <span style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                          <button
                            type="button"
                            disabled={redeemingCode !== null}
                            onClick={() => void handleRedeemCode(win.redemption_code, false)}
                            className="btn btn-danger"
                            style={{ padding: '4px 10px', fontSize: 12 }}
                          >
                            {redeemingCode === win.redemption_code ? '核销中...' : '确认核销?'}
                          </button>
                          <button
                            type="button"
                            disabled={redeemingCode !== null}
                            onClick={() => setConfirmRedeemCode(null)}
                            className="btn btn-ghost"
                            style={{ padding: '4px 8px', fontSize: 12 }}
                          >
                            取消
                          </button>
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={redeemingCode !== null}
                          onClick={() => setConfirmRedeemCode(win.redemption_code)}
                          className="btn btn-primary"
                          style={{ padding: '4px 12px', fontSize: 12, flexShrink: 0 }}
                        >
                          立即核销
                        </button>
                      )
                    ) : (
                      <span
                        style={{
                          fontSize: 12,
                          color: 'var(--success)',
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        {getWinnerStatusLabel(win.status)}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
          <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--primary)' }}>
            本地增量 JSON 断电快照秒级恢复
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            <select
              className="mono"
              value={selectedSnapshot}
              onChange={(e) => setSelectedSnapshot(e.target.value)}
              disabled={snapshots.length === 0 || restoring}
              style={{ flex: 1 }}
            >
              {snapshots.length === 0 ? (
                <option value="">暂无可用快照</option>
              ) : (
                snapshots.map((snap) => (
                  <option key={snap} value={snap}>
                    {snap}
                  </option>
                ))
              )}
            </select>
            <button
              type="button"
              disabled={snapshots.length === 0 || restoring}
              onClick={() => void handleRestoreSnapshot()}
              className="btn btn-danger"
            >
              {restoring ? '正在恢复...' : '恢复至此快照'}
            </button>
          </div>
        </div>

        {statusNotice && (
          <div style={{ fontSize: 13, color: statusIsError ? 'var(--danger)' : 'var(--secondary)' }}>
            {statusNotice}
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 新增奖项 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--primary)' }}>
          阶梯奖项配置与真随机开奖
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 84px 84px 114px auto',
            gap: 8,
            marginBottom: 10,
          }}
        >
          <input value={prizeName} onChange={(e) => setPrizeName(e.target.value)} placeholder="奖项名" />
          <input value={rewardDesc} onChange={(e) => setRewardDesc(e.target.value)} placeholder="奖品描述" />
          <input
            type="text"
            inputMode="numeric"
            value={quotaDraft}
            onChange={(e) => {
              setQuotaDraft(e.target.value)
              if (quotaValidationError) setQuotaValidationError('')
            }}
            onBlur={() => {
              const parsed = validatePrizeQuotaDrafts(quotaDraft, batchSizeDraft)
              setQuotaValidationError(parsed.error || '')
            }}
            title="总名额"
            placeholder="总名额"
          />
          <input
            type="text"
            inputMode="numeric"
            value={batchSizeDraft}
            onChange={(e) => {
              setBatchSizeDraft(e.target.value)
              if (quotaValidationError) setQuotaValidationError('')
            }}
            onBlur={() => {
              const parsed = validatePrizeQuotaDrafts(quotaDraft, batchSizeDraft)
              setQuotaValidationError(parsed.error || '')
            }}
            title="单次抽取人数"
            placeholder="单次抽"
          />
          <select value={theme} onChange={(e) => setTheme(e.target.value as VisualTheme)}>
            <option value="sphere_3d">{getVisualThemeLabel('sphere_3d')}</option>
            <option value="lucky_wheel">{getVisualThemeLabel('lucky_wheel')}</option>
          </select>
          <button type="button" onClick={() => void handleAddPrize()} className="btn btn-secondary">
            + 新增
          </button>
        </div>

        {quotaValidationError && (
          <div style={{ fontSize: 12, color: 'var(--danger)', marginBottom: 10 }}>
            {quotaValidationError}
          </div>
        )}

        {/* 进阶参数行：定向分组、允许跨奖叠加、奖品实物图上传 */}
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 12,
            marginBottom: 12,
            padding: '10px 12px',
            borderRadius: 10,
            background: 'rgba(20, 7, 11, 0.45)',
            border: '1px solid rgba(74, 35, 45, 0.5)',
            fontSize: 12,
          }}
        >
          <input
            value={targetGroup}
            onChange={(e) => setTargetGroup(e.target.value)}
            placeholder="定向抽取分组（选填，留空全员池）"
            style={{ width: 220, height: 34 }}
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--on-surface-variant)' }}>
            <input
              type="checkbox"
              checked={allowRepeatWin}
              onChange={(e) => setAllowRepeatWin(e.target.checked)}
            />
            允许跨奖叠加中奖（适合阳光普照奖）
          </label>

          <input
            ref={prizeImageInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleUploadPrizeImage(e)}
            style={{ display: 'none' }}
          />
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
            {prizeImageUrl && (
              <>
                <img
                  src={prizeImageUrl}
                  alt="奖品实物图预览"
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 6,
                    objectFit: 'cover',
                    border: '1px solid rgba(243, 198, 182, 0.4)',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setPrizeImageUrl('')}
                  className="btn btn-ghost"
                  style={{ padding: '4px 8px', fontSize: 12 }}
                >
                  清除配图
                </button>
              </>
            )}
            <button
              type="button"
              disabled={uploadingPrizeImage}
              onClick={() => prizeImageInputRef.current?.click()}
              className="btn btn-secondary"
              style={{ padding: '6px 12px', fontSize: 12 }}
            >
              {uploadingPrizeImage ? '上传中...' : prizeImageUrl ? '更换实物图' : '上传奖品实物图'}
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, fontSize: 12, color: 'var(--on-surface-variant)' }}>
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
      </div>

      {statusNotice && (
        <div style={{ fontSize: 13, color: statusIsError ? 'var(--danger)' : 'var(--secondary)' }}>
          {statusNotice}
        </div>
      )}

      {/* 奖项开奖列表 */}
      <input
        ref={editImageInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleUploadEditPrizeImage(e)}
        style={{ display: 'none' }}
      />
      <div className="velvet-surface" style={{ borderRadius: 14, overflow: 'hidden' }}>
        {prizes.length === 0 ? (
          <div style={{ padding: 24, textAlign: 'center', color: 'var(--on-surface-variant)' }}>
            尚未创建奖项，请在上方添加一等奖/特等奖后即可开奖。
          </div>
        ) : (
          prizes.map((tier) => {
            const isEditing = editingPrizeId === tier.id
            return (
              <div
                key={tier.id}
                style={{
                  padding: '14px 16px',
                  borderBottom: '1px solid rgba(74, 35, 45, 0.55)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                    {tier.image_url && (
                      <img
                        src={tier.image_url}
                        alt={`${tier.name}奖品图`}
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 8,
                          objectFit: 'cover',
                          border: '1px solid rgba(243, 198, 182, 0.35)',
                          flexShrink: 0,
                        }}
                      />
                    )}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>
                        {tier.name}{' '}
                        <span style={{ color: 'var(--on-surface-variant)', fontWeight: 400, fontSize: 13 }}>
                          {tier.reward_desc}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
                        进度 {tier.drawn_count} / {tier.total_quota} · 单次抽 {tier.batch_size} 人 ·{' '}
                        {getVisualThemeLabel(tier.visual_theme)}
                        {tier.target_group ? ` · 限分组[${tier.target_group}]` : ''}
                        {tier.allow_repeat_win ? ' · 可叠加中奖' : ''}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    <button
                      type="button"
                      onClick={() => (isEditing ? handleCancelEditPrize() : handleStartEditPrize(tier))}
                      className="btn btn-secondary"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                    >
                      {isEditing ? '收起' : '编辑'}
                    </button>
                    <button
                      type="button"
                      disabled={deletingPrizeId !== null}
                      onClick={() => void handleDeletePrize(tier)}
                      className="btn btn-danger"
                      style={{ padding: '6px 10px', fontSize: 12 }}
                    >
                      {deletingPrizeId === tier.id ? '删除中...' : '删除'}
                    </button>
                    <button
                      type="button"
                      disabled={drawing || tier.drawn_count >= tier.total_quota}
                      onClick={() => void handleDraw(tier.id)}
                      className="btn btn-primary"
                    >
                      {tier.drawn_count >= tier.total_quota ? '已抽完' : '立即开奖'}
                    </button>
                  </div>
                </div>

                {/* 内联奖项完整字段编辑表单 */}
                {isEditing && (
                  <div
                    style={{
                      marginTop: 12,
                      padding: 12,
                      borderRadius: 10,
                      background: 'rgba(20, 7, 11, 0.55)',
                      border: '1px solid rgba(243, 198, 182, 0.28)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '1fr 1fr 88px 88px 116px',
                        gap: 8,
                      }}
                    >
                      <input
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        placeholder="奖项名称"
                      />
                      <input
                        value={editRewardDesc}
                        onChange={(e) => setEditRewardDesc(e.target.value)}
                        placeholder="奖品描述"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editQuotaDraft}
                        onChange={(e) => {
                          setEditQuotaDraft(e.target.value)
                          if (editValidationError) setEditValidationError('')
                        }}
                        onBlur={() => {
                          const parsed = validatePrizeQuotaDrafts(editQuotaDraft, editBatchSizeDraft)
                          setEditValidationError(parsed.error || '')
                        }}
                        title="总名额"
                        placeholder="总名额"
                      />
                      <input
                        type="text"
                        inputMode="numeric"
                        value={editBatchSizeDraft}
                        onChange={(e) => {
                          setEditBatchSizeDraft(e.target.value)
                          if (editValidationError) setEditValidationError('')
                        }}
                        onBlur={() => {
                          const parsed = validatePrizeQuotaDrafts(editQuotaDraft, editBatchSizeDraft)
                          setEditValidationError(parsed.error || '')
                        }}
                        title="单次抽取人数"
                        placeholder="单次抽"
                      />
                      <select
                        value={editTheme}
                        onChange={(e) => setEditTheme(e.target.value as VisualTheme)}
                      >
                        <option value="sphere_3d">{getVisualThemeLabel('sphere_3d')}</option>
                        <option value="lucky_wheel">{getVisualThemeLabel('lucky_wheel')}</option>
                      </select>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: 12,
                        fontSize: 12,
                      }}
                    >
                      <input
                        value={editTargetGroup}
                        onChange={(e) => setEditTargetGroup(e.target.value)}
                        placeholder="分组限制（留空全员池）"
                        style={{ width: 200, height: 34 }}
                      />
                      <label style={{ display: 'flex', alignItems: 'center', gap: 6, color: 'var(--on-surface-variant)' }}>
                        <input
                          type="checkbox"
                          checked={editAllowRepeatWin}
                          onChange={(e) => setEditAllowRepeatWin(e.target.checked)}
                        />
                        允许重复中奖
                      </label>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
                        {editImageUrl && (
                          <>
                            <img
                              src={editImageUrl}
                              alt="编辑奖品图预览"
                              style={{
                                width: 32,
                                height: 32,
                                borderRadius: 6,
                                objectFit: 'cover',
                                border: '1px solid rgba(243, 198, 182, 0.4)',
                              }}
                            />
                            <button
                              type="button"
                              onClick={() => setEditImageUrl('')}
                              className="btn btn-ghost"
                              style={{ padding: '4px 8px', fontSize: 12 }}
                            >
                              清除配图
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          disabled={uploadingEditImage}
                          onClick={() => editImageInputRef.current?.click()}
                          className="btn btn-secondary"
                          style={{ padding: '4px 10px', fontSize: 12 }}
                        >
                          {uploadingEditImage ? '上传中...' : editImageUrl ? '更换实物图' : '上传实物图'}
                        </button>
                      </div>
                    </div>

                    {editValidationError && (
                      <div style={{ fontSize: 12, color: 'var(--danger)' }}>{editValidationError}</div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={handleCancelEditPrize}
                        className="btn btn-ghost"
                        style={{ padding: '5px 12px', fontSize: 12 }}
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit || uploadingEditImage}
                        onClick={() => void handleSaveEditPrize(tier)}
                        className="btn btn-primary"
                        style={{ padding: '5px 14px', fontSize: 12 }}
                      >
                        {savingEdit ? '保存中...' : '保存修改'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )
          })
        )}
      </div>

      {/* 快捷缺席补抽核对列表 */}
      {winners.length > 0 && (
        <div className="velvet-surface" style={{ padding: 14, borderRadius: 14 }}>
          <div style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginBottom: 8 }}>
            本场中奖记录与应急补抽
          </div>
          <div style={{ maxHeight: 190, overflowY: 'auto' }}>
            {winners.map((win) => (
              <div
                key={win.win_record_id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 0',
                  borderBottom: '1px solid rgba(74, 35, 45, 0.5)',
                  fontSize: 13,
                }}
              >
                <span>
                  <strong style={{ color: 'var(--primary)' }}>[{win.prize_name}]</strong>{' '}
                  {win.display_name}{' '}
                  <span className="mono" style={{ color: 'var(--on-surface-variant)' }}>
                    ({win.lucky_number} · {win.redemption_code})
                  </span>
                </span>
                {win.status === 'valid' ? (
                  <button
                    type="button"
                    disabled={forfeitingId !== null}
                    onClick={() => void handleForfeitAndRedraw(win.win_record_id)}
                    className="btn btn-danger"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                  >
                    {forfeitingId === win.win_record_id ? '补抽中...' : '缺席作废并补抽'}
                  </button>
                ) : (
                  <span style={{ fontSize: 12, color: win.status === 'redeemed' ? 'var(--success)' : 'var(--on-surface-variant)' }}>
                    {getWinnerStatusLabel(win.status)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
