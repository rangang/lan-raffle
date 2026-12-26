import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type { JoinMode, ParticipantAdmin, ScenePreset, SessionConfig } from '../../types/domain'

const ROW_HEIGHT = 42
const VIEWPORT_HEIGHT = 336

interface RosterManagerPanelProps {
  session: SessionConfig
  roster: ParticipantAdmin[]
  onRefresh: () => Promise<void>
}

/**
 * 导播名单池管理与审核面板（内置定高虚拟滚动视窗，1000+ 人列表渲染稳保 60FPS）
 * @param props 场次设置、完整名单与刷新回调
 * @returns 名单与审核管理卡片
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
  const [statusNotice, setStatusNotice] = useState<string>('')
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  // NOTE: 当后端场次配置变更或执行快照恢复后，同步最新字段到本地表单状态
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

  // NOTE: 列表长度缩减时夹紧滚动偏移量，防止切换筛选或批量审核后视窗落在空白区域
  useEffect(() => {
    const maxScroll = Math.max(0, filteredList.length * ROW_HEIGHT - VIEWPORT_HEIGHT)
    if (scrollTop > maxScroll) {
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTop = maxScroll
      }
      setScrollTop(maxScroll)
    }
  }, [filteredList.length, scrollTop])

  const handleToggleOnlyPending = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
    setScrollTop(0)
    setOnlyPending((prev) => !prev)
  }

  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - 2)
  const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + 4
  const visibleItems = filteredList.slice(startIdx, startIdx + visibleCount)

  const handleSaveSession = async () => {
    setStatusNotice('')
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
      setStatusNotice('场次配置已保存')
      await onRefresh()
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '保存场次配置失败')
    }
  }

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setStatusNotice('')
    const form = new FormData()
    form.append('file', file)
    try {
      await requestJson('/api/v1/admin/roster/import-excel', { method: 'POST', body: form })
      setStatusNotice(`名单文件 ${file.name} 导入成功`)
      await onRefresh()
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '导入名单文件失败')
    } finally {
      e.target.value = ''
    }
  }

  const handleBatchReview = async (ids: number[], approve: boolean) => {
    if (ids.length === 0) return
    setStatusNotice('')
    try {
      await requestJson('/api/v1/admin/roster/review', {
        method: 'POST',
        body: JSON.stringify({ participant_ids: ids, approve }),
      })
      setStatusNotice(`已${approve ? '通过' : '驳回'} ${ids.length} 条审核申请`)
      await onRefresh()
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : '批量审核操作失败')
    }
  }

  return (
    <div style={{ background: 'var(--bg-panel)', padding: 16, borderRadius: 12 }}>
      <h3 style={{ marginBottom: 12 }}>1. 场次与双名单池管理（总计 {roster.length} 人）</h3>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="活动主标题" />
        <select
          value={scenePreset}
          onChange={(e) => setScenePreset(e.target.value as ScenePreset)}
        >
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
          value={entryPin}
          maxLength={4}
          onChange={(e) => setEntryPin(e.target.value)}
          placeholder="可选4位数字PIN码(留空不限)"
        />
        <input
          type="number"
          value={capacity}
          onChange={(e) => setCapacity(Number(e.target.value) || 200)}
          placeholder="预计会场人数(>=500触发/22检测)"
        />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <input
            type="checkbox"
            checked={allowJoin}
            onChange={(e) => setAllowJoin(e.target.checked)}
          />
          开启手机扫码入池通道
        </label>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => void handleSaveSession()}
          style={{ padding: '8px 14px', background: 'var(--accent-blue)', color: '#fff' }}
        >
          保存场次配置
        </button>
        <label
          style={{
            padding: '8px 14px',
            background: 'var(--bg-card)',
            borderRadius: 8,
            fontSize: 13,
            cursor: 'pointer',
          }}
        >
          导入 Excel/CSV 白名单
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
            style={{ padding: '8px 14px', background: 'var(--accent-green)', color: '#fff' }}
          >
            一键通过全部待审 ({pendingIds.length})
          </button>
        )}
        <button
          type="button"
          onClick={handleToggleOnlyPending}
          style={{ padding: '8px 12px', background: 'var(--bg-card)', color: '#fff' }}
        >
          {onlyPending ? '显示全部名单' : `仅看待审(${pendingIds.length})`}
        </button>
      </div>

      {statusNotice && (
        <div style={{ fontSize: 13, color: 'var(--accent-gold)', marginBottom: 10 }}>
          {statusNotice}
        </div>
      )}

      {/* 定高虚拟滚动容器 */}
      <div
        ref={scrollContainerRef}
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        style={{
          height: VIEWPORT_HEIGHT,
          overflowY: 'auto',
          border: '1px solid var(--border-subtle)',
          borderRadius: 8,
          position: 'relative',
        }}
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
                  padding: '0 12px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid var(--border-subtle)',
                  fontSize: 13,
                }}
              >
                <span>
                  {person.lucky_number} · <strong>{person.display_name}</strong> ({person.group_name})
                  [{person.camp === 'red' ? '红' : '蓝'} x{person.weight_bonus}]
                </span>
                <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span>{person.review_status}</span>
                  {person.review_status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleBatchReview([person.id], true)}
                        style={{
                          padding: '3px 8px',
                          background: 'var(--accent-green)',
                          color: '#fff',
                        }}
                      >
                        通过
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleBatchReview([person.id], false)}
                        style={{
                          padding: '3px 8px',
                          background: 'var(--accent-red)',
                          color: '#fff',
                        }}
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
  )
}
