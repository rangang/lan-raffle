import { type ChangeEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  Check,
  CheckCheck,
  Download,
  Filter,
  Pencil,
  Save,
  Search,
  Settings2,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui'
import { ParticipantAvatar } from '@/components/participant-avatar'
import { requestJson } from '@/services/api-client'
import type {
  CampType,
  JoinMode,
  ParticipantAdmin,
  ScenePreset,
  SessionConfig,
} from '@/types/domain'
import {
  getCampLabel,
  getJoinModeLabel,
  getReviewStatusLabel,
  getScenePresetLabel,
} from '@/utils/labels'

const ROW_HEIGHT = 48
const VIEWPORT_HEIGHT = 480

interface RosterManagerPanelProps {
  session: SessionConfig
  roster: ParticipantAdmin[]
  onRefresh: () => Promise<void>
}

/**
 * 导播双池名单与审核管理面板（首屏聚焦虚拟滚动名单表，场次配置/新增嘉宾/编辑嘉宾全部收进 Dialog 弹窗）
 * @param props 场次设置、完整名单与刷新回调
 * @returns 名单与审核面板
 */
export function RosterManagerPanel({ session, roster, onRefresh }: RosterManagerPanelProps) {
  // 场次配置弹窗状态
  const [sessionDialogOpen, setSessionDialogOpen] = useState<boolean>(false)
  const [title, setTitle] = useState<string>(session.title)
  const [scenePreset, setScenePreset] = useState<ScenePreset>(session.scene_preset)
  const [joinMode, setJoinMode] = useState<JoinMode>(session.join_mode)
  const [entryPin, setEntryPin] = useState<string>(session.entry_pin_preview || '')
  const [capacityDraft, setCapacityDraft] = useState<string>(String(session.expected_capacity))
  const [allowJoin, setAllowJoin] = useState<boolean>(session.allow_join)
  const [savingSession, setSavingSession] = useState<boolean>(false)

  // 手动新增嘉宾弹窗状态
  const [addGuestDialogOpen, setAddGuestDialogOpen] = useState<boolean>(false)
  const [newName, setNewName] = useState<string>('')
  const [newIdentifier, setNewIdentifier] = useState<string>('')
  const [newGroupName, setNewGroupName] = useState<string>('现场嘉宾')
  const [newCamp, setNewCamp] = useState<CampType>('red')
  const [addingGuest, setAddingGuest] = useState<boolean>(false)

  // 编辑嘉宾弹窗状态
  const [editingPerson, setEditingPerson] = useState<ParticipantAdmin | null>(null)
  const [editName, setEditName] = useState<string>('')
  const [editGroupName, setEditGroupName] = useState<string>('')
  const [editCamp, setEditCamp] = useState<CampType>('red')
  const [editWeightDraft, setEditWeightDraft] = useState<string>('1')
  const [savingPerson, setSavingPerson] = useState<boolean>(false)

  // 列表筛选、虚拟滚动与移出确认状态
  const [scrollTop, setScrollTop] = useState<number>(0)
  const [onlyPending, setOnlyPending] = useState<boolean>(false)
  const [searchKeyword, setSearchKeyword] = useState<string>('')
  const [downloadingTemplate, setDownloadingTemplate] = useState<boolean>(false)
  const [removingPersonId, setRemovingPersonId] = useState<number | null>(null)
  const [pendingRemovePerson, setPendingRemovePerson] = useState<ParticipantAdmin | null>(null)
  const scrollContainerRef = useRef<HTMLDivElement | null>(null)
  const excelInputRef = useRef<HTMLInputElement | null>(null)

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
    const keyword = searchKeyword.trim().toLowerCase()
    return roster.filter((p) => {
      if (onlyPending && p.review_status !== 'pending') return false
      if (!keyword) return true
      return (
        p.display_name.toLowerCase().includes(keyword) ||
        p.lucky_number.toLowerCase().includes(keyword) ||
        p.group_name.toLowerCase().includes(keyword)
      )
    })
  }, [onlyPending, roster, searchKeyword])

  const pendingIds = useMemo(
    () => roster.filter((p) => p.review_status === 'pending').map((p) => p.id),
    [roster],
  )

  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0
    }
    setScrollTop(0)
  }, [onlyPending, searchKeyword])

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
    if (savingSession) return
    const trimmedCap = capacityDraft.trim()
    if (!/^[1-9]\d*$/.test(trimmedCap)) {
      toast.error('预计会场人数必须为大于 0 的正整数')
      return
    }
    setSavingSession(true)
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
      toast.success('场次配置已保存并同步大屏')
      setSessionDialogOpen(false)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存场次配置失败')
    } finally {
      setSavingSession(false)
    }
  }

  const handleAddGuest = async () => {
    if (addingGuest) return
    if (!newName.trim()) {
      toast.error('请输入嘉宾姓名')
      return
    }
    setAddingGuest(true)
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
      toast.success(`已手动新增嘉宾：${newName.trim()}`)
      setNewName('')
      setNewIdentifier('')
      setAddGuestDialogOpen(false)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '手动新增嘉宾失败')
    } finally {
      setAddingGuest(false)
    }
  }

  const openEditPersonDialog = (person: ParticipantAdmin) => {
    setEditingPerson(person)
    setEditName(person.display_name)
    setEditGroupName(person.group_name)
    setEditCamp(person.camp)
    setEditWeightDraft(String(person.weight_bonus))
  }

  const handleSavePerson = async () => {
    if (!editingPerson || savingPerson) return
    if (!editName.trim()) {
      toast.error('嘉宾姓名不能为空')
      return
    }
    const trimmedWeight = editWeightDraft.trim()
    if (!/^[1-9]\d*$/.test(trimmedWeight)) {
      toast.error('抽奖权重必须为大于 0 的正整数')
      return
    }
    setSavingPerson(true)
    try {
      await requestJson(`/api/v1/admin/roster/${editingPerson.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: editName.trim(),
          group_name: editGroupName.trim() || '默认分组',
          camp: editCamp,
          weight_bonus: Number.parseInt(trimmedWeight, 10),
        }),
      })
      setEditingPerson(null)
      toast.success(`已更新嘉宾信息：${editName.trim()}`)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '更新嘉宾信息失败')
    } finally {
      setSavingPerson(false)
    }
  }

  const handleConfirmRemovePerson = async () => {
    if (!pendingRemovePerson || removingPersonId !== null) return
    const person = pendingRemovePerson
    setRemovingPersonId(person.id)
    try {
      await requestJson(`/api/v1/admin/roster/${person.id}`, {
        method: 'DELETE',
      })
      setPendingRemovePerson(null)
      toast.success(`已移出嘉宾：${person.display_name}`)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '移出嘉宾失败')
    } finally {
      setRemovingPersonId(null)
    }
  }

  const handleDownloadTemplate = async () => {
    if (downloadingTemplate) return
    setDownloadingTemplate(true)
    const filename = 'roster_import_template.xlsx'
    try {
      const response = await fetch('/api/v1/admin/roster/template', {
        method: 'GET',
        credentials: 'include',
      })
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({ detail: response.statusText }))) as {
          detail?: string
        }
        throw new Error(errBody.detail || `下载模板失败（HTTP ${response.status}）`)
      }
      const blob = await response.blob()
      const downloadUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      try {
        anchor.href = downloadUrl
        anchor.download = filename
        document.body.appendChild(anchor)
        anchor.click()
      } finally {
        anchor.remove()
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
      toast.success(`已开始下载导入模板：${filename}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '下载导入模板失败')
    } finally {
      setDownloadingTemplate(false)
    }
  }

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const form = new FormData()
    form.append('file', file)
    try {
      const res = await requestJson<{ imported_count: number }>('/api/v1/admin/roster/import-excel', {
        method: 'POST',
        body: form,
      })
      toast.success(`已导入 ${res.imported_count} 名预设名单并自动备份快照`)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '导入名单失败')
    } finally {
      e.target.value = ''
    }
  }

  const handleBatchReview = async (ids: number[], approve: boolean) => {
    if (ids.length === 0) return
    try {
      await requestJson('/api/v1/admin/roster/review', {
        method: 'POST',
        body: JSON.stringify({ participant_ids: ids, approve }),
      })
      toast.success(approve ? `已通过 ${ids.length} 条入池申请` : `已驳回 ${ids.length} 条申请`)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '审核操作失败')
    }
  }

  return (
    <div className="flex flex-col gap-3.5">
      {/* 顶部紧凑场次摘要条 + 弹窗触发按钮 */}
      <Card variant="glass" className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-foreground">{session.title}</span>
          <Badge variant="gold">{getJoinModeLabel(session.join_mode)}</Badge>
          <Badge variant={session.allow_join ? 'success' : 'secondary'}>
            {session.allow_join ? '扫码入池：开放中' : '扫码入池：已关闭'}
          </Badge>
          <Badge variant="outline" className="mono">
            口令：{session.entry_pin_preview || '未设'}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setSessionDialogOpen(true)}
          >
            <Settings2 className="h-3.5 w-3.5" />
            场次与入池设置
          </Button>

          <input
            ref={excelInputRef}
            type="file"
            accept=".xlsx"
            onChange={(e) => void handleFileUpload(e)}
            className="hidden"
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => excelInputRef.current?.click()}
          >
            <Upload className="h-3.5 w-3.5" />
            导入名单
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={downloadingTemplate}
            onClick={() => void handleDownloadTemplate()}
          >
            <Download className="h-3.5 w-3.5" />
            {downloadingTemplate ? '生成中...' : '下载模板'}
          </Button>
          <Button type="button" size="sm" onClick={() => setAddGuestDialogOpen(true)}>
            <UserPlus className="h-3.5 w-3.5" />
            新增嘉宾
          </Button>
        </div>
      </Card>

      {/* 首屏主体：定高虚拟滚动名单列表 */}
      <Card variant="glass" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border px-4 py-2.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <Users className="h-4 w-4 text-primary" />
            <span className="font-semibold text-foreground">双池参与者名单</span>
            <Badge variant="secondary" className="mono">
              共 {filteredList.length} 人
            </Badge>
            <Button
              type="button"
              size="sm"
              variant={onlyPending ? 'default' : 'ghost'}
              onClick={() => setOnlyPending((prev) => !prev)}
              className="h-7 px-2.5 text-xs"
            >
              <Filter className="h-3 w-3" />
              {onlyPending ? '显示全部' : `仅看待审 (${pendingIds.length})`}
            </Button>
            {pendingIds.length > 0 && (
              <Button
                type="button"
                size="sm"
                variant="success"
                onClick={() => void handleBatchReview(pendingIds, true)}
                className="h-7 px-2.5 text-xs"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                一键通过全部 ({pendingIds.length})
              </Button>
            )}
          </div>

          <div className="relative flex w-full max-w-[260px] items-center">
            <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={searchKeyword}
              onChange={(e) => setSearchKeyword(e.target.value)}
              placeholder="搜索姓名、幸运号或分组"
              className="h-8 pl-8 pr-7 text-xs"
            />
            {searchKeyword && (
              <button
                type="button"
                aria-label="清空搜索"
                onClick={() => setSearchKeyword('')}
                className="absolute right-2 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
          style={{ height: VIEWPORT_HEIGHT }}
          className="relative overflow-y-auto"
        >
          {filteredList.length === 0 ? (
            <div className="grid h-full place-items-center text-xs text-muted-foreground">
              暂无符合条件的参与者
            </div>
          ) : (
            <div style={{ height: filteredList.length * ROW_HEIGHT }} className="relative">
              {visibleItems.map((person, offset) => {
                const index = startIdx + offset
                return (
                  <div
                    key={person.id}
                    style={{
                      top: index * ROW_HEIGHT,
                      height: ROW_HEIGHT,
                    }}
                    className="absolute left-0 right-0 flex items-center justify-between gap-2 border-b border-border/50 px-4 text-[13px] transition-colors hover:bg-[var(--surface-low)]/45"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <ParticipantAvatar
                        displayName={person.display_name}
                        avatarUrl={person.avatar_url}
                        seed={`${person.lucky_number}-${person.display_name}`}
                        size={28}
                        ringColor="var(--border-subtle)"
                        ringWidth={1.5}
                      />
                      <div className="min-w-0 truncate">
                        <span className="mono mr-2.5 text-primary">{person.lucky_number}</span>
                        <strong className="text-foreground">{person.display_name}</strong>{' '}
                        <span className="text-xs text-muted-foreground">
                          {person.group_name} · {getCampLabel(person.camp)} ×{person.weight_bonus}
                        </span>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <Badge
                        variant={
                          person.review_status === 'approved'
                            ? 'success'
                            : person.review_status === 'pending'
                              ? 'warning'
                              : 'secondary'
                        }
                        className="px-2 py-0 text-[11px]"
                      >
                        {person.review_status === 'approved'
                          ? person.is_online
                            ? '已入池 · 在线'
                            : '已入池 · 保活'
                          : getReviewStatusLabel(person.review_status)}
                      </Badge>

                      {person.review_status === 'pending' && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="success"
                            onClick={() => void handleBatchReview([person.id], true)}
                            className="h-7 px-2 text-xs"
                          >
                            <Check className="h-3 w-3" />
                            通过
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleBatchReview([person.id], false)}
                            className="h-7 px-2 text-xs"
                          >
                            驳回
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => openEditPersonDialog(person)}
                        className="h-7 px-2 text-xs"
                      >
                        <Pencil className="h-3 w-3" />
                        编辑
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={removingPersonId !== null}
                        onClick={() => setPendingRemovePerson(person)}
                        className="h-7 px-2 text-xs"
                      >
                        <Trash2 className="h-3 w-3" />
                        踢出
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </Card>

      {/* 弹窗 1：场次与入池规则设置 */}
      <Dialog open={sessionDialogOpen} onOpenChange={setSessionDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-primary" />
              场次与入池设置
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="session-title">活动主标题</Label>
              <Input
                id="session-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：2026 年度盛典抽奖晚宴"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>活动场景预设</Label>
                <Select value={scenePreset} onValueChange={(v) => setScenePreset(v as ScenePreset)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="annual_party">
                      {getScenePresetLabel('annual_party')}
                    </SelectItem>
                    <SelectItem value="campus_event">
                      {getScenePresetLabel('campus_event')}
                    </SelectItem>
                    <SelectItem value="store_promo">
                      {getScenePresetLabel('store_promo')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>观众入池审核模式</Label>
                <Select value={joinMode} onValueChange={(v) => setJoinMode(v as JoinMode)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">{getJoinModeLabel('open')}</SelectItem>
                    <SelectItem value="whitelist_or_apply">
                      {getJoinModeLabel('whitelist_or_apply')}
                    </SelectItem>
                    <SelectItem value="manual_review">
                      {getJoinModeLabel('manual_review')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="session-pin">入场口令（4 位数字，选填）</Label>
                <Input
                  id="session-pin"
                  className="mono"
                  value={entryPin}
                  maxLength={4}
                  onChange={(e) => setEntryPin(e.target.value)}
                  placeholder="留空不设口令"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="session-cap">预计会场人数</Label>
                <Input
                  id="session-cap"
                  type="text"
                  inputMode="numeric"
                  value={capacityDraft}
                  onChange={(e) => setCapacityDraft(e.target.value)}
                  placeholder="例如：500"
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border bg-[var(--surface-low)]/70 px-3.5 py-2.5">
              <Label htmlFor="session-allow-join" className="cursor-pointer text-foreground">
                开启扫码入池
              </Label>
              <Switch
                id="session-allow-join"
                checked={allowJoin}
                onCheckedChange={setAllowJoin}
              />
            </div>

            <p className="text-[11px] text-muted-foreground">
              导入表格列：姓名（必填）、分组、工号/手机号
            </p>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={savingSession}
              onClick={() => setSessionDialogOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={savingSession}
              onClick={() => void handleSaveSession()}
            >
              <Save className="h-3.5 w-3.5" />
              {savingSession ? '保存中...' : '保存并同步大屏'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 2：手动新增嘉宾 */}
      <Dialog open={addGuestDialogOpen} onOpenChange={setAddGuestDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-4 w-4 text-primary" />
              新增嘉宾
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="add-guest-name">嘉宾姓名 *</Label>
              <Input
                id="add-guest-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="请输入嘉宾姓名"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="add-guest-id">工号 / 手机号（选填）</Label>
              <Input
                id="add-guest-id"
                value={newIdentifier}
                onChange={(e) => setNewIdentifier(e.target.value)}
                placeholder="用于白名单核对或复盘报表"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="add-guest-group">所属分组</Label>
                <Input
                  id="add-guest-group"
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="如研发部"
                />
              </div>
              <div className="space-y-1.5">
                <Label>互动阵营</Label>
                <Select value={newCamp} onValueChange={(v) => setNewCamp(v as CampType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="red">{getCampLabel('red')}</SelectItem>
                    <SelectItem value="blue">{getCampLabel('blue')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={addingGuest}
              onClick={() => setAddGuestDialogOpen(false)}
            >
              取消
            </Button>
            <Button type="button" disabled={addingGuest} onClick={() => void handleAddGuest()}>
              {addingGuest ? '新增中...' : '确认新增嘉宾'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 弹窗 3：编辑嘉宾信息 */}
      <Dialog
        open={editingPerson !== null}
        onOpenChange={(open) => {
          if (!open) setEditingPerson(null)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              编辑嘉宾{' '}
              <span className="mono text-sm font-normal text-primary">
                {editingPerson?.lucky_number}
              </span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="edit-guest-name">嘉宾姓名 *</Label>
              <Input
                id="edit-guest-name"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-guest-group">所属分组</Label>
              <Input
                id="edit-guest-group"
                value={editGroupName}
                onChange={(e) => setEditGroupName(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>互动阵营</Label>
                <Select value={editCamp} onValueChange={(v) => setEditCamp(v as CampType)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="red">{getCampLabel('red')}</SelectItem>
                    <SelectItem value="blue">{getCampLabel('blue')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-guest-weight">抽奖权重倍数 *</Label>
                <Input
                  id="edit-guest-weight"
                  type="text"
                  inputMode="numeric"
                  value={editWeightDraft}
                  onChange={(e) => setEditWeightDraft(e.target.value)}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={savingPerson}
              onClick={() => setEditingPerson(null)}
            >
              取消
            </Button>
            <Button type="button" disabled={savingPerson} onClick={() => void handleSavePerson()}>
              {savingPerson ? '保存中...' : '保存修改'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 踢出嘉宾二次确认 */}
      <AlertDialog
        open={pendingRemovePerson !== null}
        onOpenChange={(open) => {
          if (!open) setPendingRemovePerson(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认将该嘉宾移出本场名单？</AlertDialogTitle>
            <AlertDialogDescription>
              即将移出{' '}
              <strong className="text-foreground">
                {pendingRemovePerson?.display_name}（{pendingRemovePerson?.lucky_number}）
              </strong>
              ，移出后该嘉宾将无法参与本场后续抽奖与互动。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={removingPersonId !== null}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={removingPersonId !== null}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmRemovePerson()
              }}
              variant="destructive"
            >
              {removingPersonId !== null ? '移出中...' : '确认移出'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
