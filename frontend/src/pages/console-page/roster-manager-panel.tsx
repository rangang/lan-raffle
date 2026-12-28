import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import { requestJson } from '../../services/api-client'
import type {
  CampType,
  JoinMode,
  ParticipantAdmin,
  ScenePreset,
  SessionConfig,
} from '../../types/domain'
import {
  getCampLabel,
  getJoinModeLabel,
  getReviewStatusLabel,
  getScenePresetLabel,
} from '../../utils/labels'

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
  const [capacityDraft, setCapacityDraft] = useState<string>(String(session.expected_capacity))
  const [allowJoin, setAllowJoin] = useState<boolean>(session.allow_join)
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [onlyPending, setOnlyPending] = useState<boolean>(false)
  const [statusMsg, setStatusMsg] = useState<string>('')
  const [isError, setIsError] = useState<boolean>(false)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)

  // 手动新增嘉宾表单状态
  const [newName, setNewName] = useState<string>('')
  const [newIdentifier, setNewIdentifier] = useState<string>('')
  const [newGroupName, setNewGroupName] = useState<string>('现场嘉宾')
  const [newCamp, setNewCamp] = useState<CampType>('red')
  const [addingGuest, setAddingGuest] = useState<boolean>(false)

  // 行内编辑与踢出状态
  const [editingPersonId, setEditingPersonId] = useState<number | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [editGroupName, setEditGroupName] = useState<string>('')
  const [editCamp, setEditCamp] = useState<CampType>('red')
  const [editWeightDraft, setEditWeightDraft] = useState<string>('1')
  const [savingPerson, setSavingPerson] = useState<boolean>(false)
  const [removingPersonId, setRemovingPersonId] = useState<number | null>(null)

  useEffect(() => {
    setTitle(session.title)
    setScenePreset(session.scene_preset)
    setJoinMode(session.join_mode)
    setEntryPin(session.entry_pin_preview || '')
    setCapacityDraft(String(session.expected_capacity))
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
    const trimmedCap = capacityDraft.trim()
    if (!/^[1-9]\d*$/.test(trimmedCap)) {
      setIsError(true)
      setStatusMsg('预计会场人数必须为大于 0 的正整数')
      return
    }
    try {
      await requestJson('/api/v1/admin/session', {
        method: 'PUT',
        body: JSON.stringify({
          title,
          scene_preset: scenePreset,
          join_mode: joinMode,
          entry_pin: entryPin.trim() || null,
          expected_capacity: Number.parseInt(trimmedCap, 10),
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

  const handleAddGuest = async () => {
    if (addingGuest) return
    if (!newName.trim()) {
      setIsError(true)
      setStatusMsg('请输入嘉宾姓名')
      return
    }
    setAddingGuest(true)
    setStatusMsg('')
    setIsError(false)
    try {
      await requestJson('/api/v1/admin/roster/add', {
        method: 'POST',
        body: JSON.stringify({
          display_name: newName.trim(),
          identifier: newIdentifier.trim(),
          group_name: newGroupName.trim() || '现场嘉宾',
          camp: newCamp,
        }),
      })
      setNewName('')
      setNewIdentifier('')
      setStatusMsg(`已手动新增嘉宾：${newName.trim()}`)
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '手动新增嘉宾失败')
    } finally {
      setAddingGuest(false)
    }
  }

  const handleStartEditPerson = (person: ParticipantAdmin) => {
    setEditingPersonId(person.id)
    setEditName(person.display_name)
    setEditGroupName(person.group_name)
    setEditCamp(person.camp)
    setEditWeightDraft(String(person.weight_bonus))
  }

  const handleSavePerson = async (personId: number) => {
    if (savingPerson) return
    if (!editName.trim()) {
      setIsError(true)
      setStatusMsg('嘉宾姓名不能为空')
      return
    }
    const trimmedWeight = editWeightDraft.trim()
    if (!/^[1-9]\d*$/.test(trimmedWeight)) {
      setIsError(true)
      setStatusMsg('抽奖权重必须为大于 0 的正整数')
      return
    }
    setSavingPerson(true)
    setStatusMsg('')
    setIsError(false)
    try {
      await requestJson(`/api/v1/admin/roster/${personId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: editName.trim(),
          group_name: editGroupName.trim() || '默认分组',
          camp: editCamp,
          weight_bonus: Number.parseInt(trimmedWeight, 10),
        }),
      })
      setEditingPersonId(null)
      setStatusMsg(`已更新嘉宾信息：${editName.trim()}`)
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '更新嘉宾信息失败')
    } finally {
      setSavingPerson(false)
    }
  }

  const handleRemovePerson = async (person: ParticipantAdmin) => {
    if (removingPersonId !== null) return
    if (!window.confirm(`确认将「${person.display_name}（${person.lucky_number}）」移出本场名单？`)) {
      return
    }
    setRemovingPersonId(person.id)
    setStatusMsg('')
    setIsError(false)
    try {
      await requestJson(`/api/v1/admin/roster/${person.id}`, {
        method: 'DELETE',
      })
      if (editingPersonId === person.id) {
        setEditingPersonId(null)
      }
      setStatusMsg(`已移出嘉宾：${person.display_name}`)
      await onRefresh()
    } catch (err) {
      setIsError(true)
      setStatusMsg(err instanceof Error ? err.message : '移出嘉宾失败')
    } finally {
      setRemovingPersonId(null)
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
            <option value="annual_party">{getScenePresetLabel('annual_party')}</option>
            <option value="campus_event">{getScenePresetLabel('campus_event')}</option>
            <option value="store_promo">{getScenePresetLabel('store_promo')}</option>
          </select>
          <select value={joinMode} onChange={(e) => setJoinMode(e.target.value as JoinMode)}>
            <option value="open">{getJoinModeLabel('open')}</option>
            <option value="whitelist_or_apply">{getJoinModeLabel('whitelist_or_apply')}</option>
            <option value="manual_review">{getJoinModeLabel('manual_review')}</option>
          </select>
          <input
            className="mono"
            value={entryPin}
            maxLength={4}
            onChange={(e) => setEntryPin(e.target.value)}
            placeholder="可选 4 位 PIN 口令"
          />
          <input
            type="text"
            inputMode="numeric"
            value={capacityDraft}
            onChange={(e) => setCapacityDraft(e.target.value)}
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

      {/* 手动新增嘉宾表单 */}
      <div className="velvet-surface" style={{ padding: 14, borderRadius: 14 }}>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, color: 'var(--primary)' }}>
          手动新增嘉宾入池
        </div>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr 1fr 96px auto',
            gap: 8,
            alignItems: 'center',
          }}
        >
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="嘉宾姓名（必填）"
          />
          <input
            value={newIdentifier}
            onChange={(e) => setNewIdentifier(e.target.value)}
            placeholder="工号 / 手机号（选填）"
          />
          <input
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="分组（如研发部）"
          />
          <select value={newCamp} onChange={(e) => setNewCamp(e.target.value as CampType)}>
            <option value="red">{getCampLabel('red')}</option>
            <option value="blue">{getCampLabel('blue')}</option>
          </select>
          <button
            type="button"
            disabled={addingGuest}
            onClick={() => void handleAddGuest()}
            className="btn btn-secondary"
          >
            {addingGuest ? '新增中...' : '+ 新增嘉宾'}
          </button>
        </div>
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
              const isEditing = editingPersonId === person.id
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
                    gap: 8,
                    borderBottom: '1px solid rgba(74, 35, 45, 0.55)',
                    fontSize: 13,
                  }}
                >
                  {isEditing ? (
                    <>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
                        <span className="mono" style={{ color: 'var(--primary)', fontSize: 12, flexShrink: 0 }}>
                          {person.lucky_number}
                        </span>
                        <input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          placeholder="姓名"
                          style={{ width: 96, height: 30, padding: '2px 8px', fontSize: 12 }}
                        />
                        <input
                          value={editGroupName}
                          onChange={(e) => setEditGroupName(e.target.value)}
                          placeholder="分组"
                          style={{ width: 92, height: 30, padding: '2px 8px', fontSize: 12 }}
                        />
                        <select
                          value={editCamp}
                          onChange={(e) => setEditCamp(e.target.value as CampType)}
                          style={{ width: 72, height: 30, padding: '2px 6px', fontSize: 12 }}
                        >
                          <option value="red">{getCampLabel('red')}</option>
                          <option value="blue">{getCampLabel('blue')}</option>
                        </select>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={editWeightDraft}
                          onChange={(e) => setEditWeightDraft(e.target.value)}
                          title="抽奖权重"
                          placeholder="权重"
                          style={{ width: 56, height: 30, padding: '2px 8px', fontSize: 12 }}
                        />
                      </div>
                      <span style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          disabled={savingPerson}
                          onClick={() => void handleSavePerson(person.id)}
                          className="btn btn-primary"
                          style={{ padding: '3px 10px', fontSize: 12 }}
                        >
                          {savingPerson ? '保存中' : '保存'}
                        </button>
                        <button
                          type="button"
                          disabled={savingPerson}
                          onClick={() => setEditingPersonId(null)}
                          className="btn btn-ghost"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                        >
                          取消
                        </button>
                      </span>
                    </>
                  ) : (
                    <>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                          {person.lucky_number}
                        </span>
                        <strong>{person.display_name}</strong>{' '}
                        <span style={{ color: 'var(--on-surface-variant)', fontSize: 12 }}>
                          {person.group_name} · {getCampLabel(person.camp)} ×{person.weight_bonus}
                        </span>
                      </span>
                      <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexShrink: 0 }}>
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
                            : getReviewStatusLabel(person.review_status)}
                        </span>
                        {person.review_status === 'pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => void handleBatchReview([person.id], true)}
                              className="btn btn-success"
                              style={{ padding: '3px 8px', fontSize: 12 }}
                            >
                              通过
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleBatchReview([person.id], false)}
                              className="btn btn-danger"
                              style={{ padding: '3px 8px', fontSize: 12 }}
                            >
                              驳回
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => handleStartEditPerson(person)}
                          className="btn btn-secondary"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          disabled={removingPersonId !== null}
                          onClick={() => void handleRemovePerson(person)}
                          className="btn btn-danger"
                          style={{ padding: '3px 8px', fontSize: 12 }}
                        >
                          {removingPersonId === person.id ? '移出中' : '踢出'}
                        </button>
                      </span>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
