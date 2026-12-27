import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { JoinMode, ParticipantAdmin, ScenePreset, SessionConfig } from '../../types/domain'

const ROW_HEIGHT = 44
const VIEWPORT_HEIGHT = 352

interface RosterManagerPanelProps {
  session: SessionConfig
  roster: ParticipantAdmin[]
  onRefresh: () => Promise<void>
}

/**
 * 导播双池名单与审核管理面板（内置定高虚拟滚动视窗 + 筛选归零/夹紧 + 场次同步）
 * @param props 场次设置、完整名单与刷新回调
 * @returns 名单与审核面板
 */
export function RosterManagerPanel({ session, roster, onRefresh }: RosterManagerPanelProps) {
  const [title, setTitle] = useState<string>(session.title)
  const [scenePreset, setScenePreset] = useState<ScenePreset>(session.scene_preset)
  const [joinMode, setJoinMode] = useState<JoinMode>(session.join_mode)
  const [entryPin, setEntryPin] = useState<string>(session.entry_pin_preview || '')
  const [capacity, setCapacity] = useState<number>(session.expected_capacity)
  const [allowJoin, setAllowJoin] = useState<boolean>(session.allow_join)
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [onlyPending, setOnlyPending] = useState<boolean>(false)
  const [statusMsg, setStatusMsg] = useState<string>('')
  const [isError, setIsError] = useState<boolean>(false)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    setTitle(session.title)
    setScenePreset(session.scene_preset)
    setJoinMode(session.join_mode)
    setEntryPin(session.entry_pin_preview || '')
    setCapacity(session.expected_capacity)
    setAllowJoin(session.allow_join)
  }, [
    session.title,
    session.scene_preset,
    session.join_mode,
    session.entry_pin_preview,
    session.expected_capacity,
    session.allow_join,
  ])

  const filteredList = useMemo(() => {
    return onlyPending ? roster.filter((p) => p.review_status === 'pending') : roster
  }, [onlyPending, roster])

  const pendingIds = useMemo(
    () => roster.filter((p) => p.review_status === 'pending').map((p) => p.id),
    [roster],
  )

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
    setScrollTop(0)
  }, [onlyPending])

  useEffect(() => {
    const maxScroll = Math.max(0, filteredList.length * ROW_HEIGHT - VIEWPORT_HEIGHT)
    if (scrollTop > maxScroll) {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = maxScroll
      }
      setScrollTop(maxScroll)
    }
  }, [filteredList.length, scrollTop])

  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 2)
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 4
  const visibleItems = filteredList.slice(startIdx, startIdx + visibleCount)

  const handleSaveSession = async () => {
    setStatusMsg('')
    setIsError(false)
    try {
      await requestJson('/api/v1/admin/session', {
        method: 'PUT',
        body: JSON.stringify({
          title,
          scene_preset: scenePreset,
          join_mode: joinMode,
          entry_pin: entryPin.trim() || null,
          expected_capacity: capacity,
          allow_join: allowJoin,
          preferred_ip: session.preferred_ip,
        }),
      })
      setStatusMsg('场次配置已保存并同步大屏')
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '保存场次配置失败')
    }
  }

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatusMsg('')
    setIsError(false)
    const form = new FormData()
    form.append('file', file)
    try {
      const res = await requestJson<{ imported_count: number }>('/api/v1/admin/roster/import-excel', {
        method: 'POST',
        body: form,
      })
      setStatusMsg(`已导入 ${res.imported_count} 名预设名单并自动备份快照`)
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '导入名单失败')
    } finally {
      e.target.value = ''
    }
  }

  const handleBatchReview = async (ids: number[], approve: boolean) => {
    if (ids.length === 0) return
    setStatusMsg('')
    setIsError(false)
    try {
      await requestJson('/api/v1/admin/roster/review', {
        method: 'POST',
        body: JSON.stringify({ participant_ids: ids, approve }),
      })
      setStatusMsg(approve ? `已通过 ${ids.length} 条入池申请` : `已驳回 ${ids.length} 条申请`)
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '审核操作失败')
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* 场次配置卡 */}
      <div className="velvet-surface" style={{ padding: 16, borderRadius: 14 }}>
        <div style={{ fontWeight: 700, marginBottom: 12, color: 'var(--primary)' }}>
          活动场次与入池规则配置
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, marginBottom: 12 }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="活动主标题" />
          <select value={scenePreset} onChange={(e) => setScenePreset(e.target.value as ScenePreset)}>
            <option value="annual_party">公司年会预设</option>
            <option value="campus_event">学校晚会/课堂预设</option>
            <option value="store_promo">门店促销核销预设</option>
          </select>
          <select value={joinMode} onChange={(e) => setJoinMode(e.target.value as JoinMode)}>
            <option value="open">免审直接入池</option>
            <option value="whitelist_or_apply">白名单免审 + 现场申请待审</option>
            <option value="manual_review">全员人工审核入池</option>
          </select>
          <input
            className="mono"
            value={entryPin}
            maxLength={4}
            onChange={(e) => setEntryPin(e.target.value)}
            placeholder="可选 4 位 PIN 口令"
          />
          <input
            type="number"
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value) || 200)}
            placeholder="预计会场人数(>=500测/22)"
          />
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
            <input
              type="checkbox"
              checked={allowJoin}
              onChange={(e) => setAllowJoin(e.target.checked)}
            />
            开启扫码入池通道
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          <button type="button" onClick={() => void handleSaveSession()} className="btn btn-primary">
            保存场次配置
          </button>
          <label className="btn btn-secondary">
            导入 Excel / CSV 白名单
            <input
              type="file"
              accept=".xlsx,.csv"
              onChange={(e) => void handleFileUpload(e)}
              style={{ display: 'none' }}
            />
          </label>
          {pendingIds.length > 0 && (
            <button
              type="button"
              onClick={() => void handleBatchReview(pendingIds, true)}
              className="btn btn-success"
            >
              一键通过全部待审 ({pendingIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={() => setOnlyPending((prev) => !prev)}
            className="btn btn-ghost"
          >
            {onlyPending ? '显示全部名单' : `仅看待审 (${pendingIds.length})`}
          </button>
        </div>

        {statusMsg && (
          <div
            style={{
              marginTop: 10,
              fontSize: 12,
              color: isError ? 'var(--danger)' : 'var(--secondary)',
            }}
          >
            {statusMsg}
          </div>
        )}
      </div>

      {/* 定高虚拟滚动名单列表 */}
      <div className="velvet-surface" style={{ borderRadius: 14, overflow: 'hidden' }}>
        <div
          style={{
            padding: '10px 14px',
            borderBottom: '1px solid var(--outline-variant)',
            display: 'flex',
            justifyContent: 'space-between',
            fontSize: 12,
            color: 'var(--on-surface-variant)',
          }}
        >
          <span>双池参与者名单（定高虚拟滚动）</span>
          <span className="mono">共 {filteredList.length} 人</span>
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          style={{ height: VIEWPORT_HEIGHT, overflowY: 'auto', position: 'relative' }}
        >
          <div style={{ height: filteredList.length * ROW_HEIGHT, position: 'relative' }}>
            {visibleItems.map((person, offset) => {
              const index = startIdx + offset
              return (
                <div
                  key={person.id}
                  style={{
                    position: 'absolute',
                    top: index * ROW_HEIGHT,
                    left: 0,
                    right: 0,
                    height: ROW_HEIGHT,
                    padding: '0 14px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: '1px solid rgba(74, 35, 45, 0.55)',
                    fontSize: 13,
                  }}
                >
                  <span>
                    <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                      {person.lucky_number}
                    </span>
                    <strong>{person.display_name}</strong>{' '}
                    <span style={{ color: 'var(--on-surface-variant)', fontSize: 12 }}>
                      {person.group_name} · {person.camp === 'red' ? '红方' : '蓝方'} ×
                      {person.weight_bonus}
                    </span>
                  </span>
                  <span style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <span
                      style={{
                        fontSize: 12,
                        color:
                          person.review_status === 'approved'
                            ? 'var(--success)'
                            : person.review_status === 'pending'
                              ? 'var(--warning)'
                              : 'var(--on-surface-variant)',
                      }}
                    >
                      {person.review_status === 'approved'
                        ? person.is_online
                          ? '已入池 · 在线'
                          : '已入池 · 保活'
                        : person.review_status}
                    </span>
                    {person.review_status === 'pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleBatchReview([person.id], true)}
                          className="btn btn-success"
                          style={{ padding: '3px 10px', fontSize: 12 }}
                        >
                          通过
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleBatchReview([person.id], false)}
                          className="btn btn-danger"
                          style={{ padding: '3px 10px', fontSize: 12 }}
                        >
                          驳回
                        </button>
                      </>
                    )}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
