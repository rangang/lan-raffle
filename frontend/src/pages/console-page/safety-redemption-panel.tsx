import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, History, RotateCcw, Search, ShieldCheck, Ticket, X } from 'lucide-react'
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
  CardContent,
  CardHeader,
  CardTitle,
  Dialog,
  DialogContent,
  DialogDescription,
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
} from '@/components/ui'
import { requestJson } from '@/services/api-client'
import type { WinnerAdmin } from '@/types/domain'
import { getWinnerStatusLabel } from '@/utils/labels'

interface SafetyRedemptionPanelProps {
  winners: WinnerAdmin[]
  snapshots: string[]
  redeemTicketCode: (code: string) => Promise<{ display_name: string; prize_name: string }>
  onRefresh: () => Promise<void>
}

/**
 * 门店 6 位防伪码核销台（主屏聚焦高频核销，低频高危的断电快照恢复收进独立 Dialog）
 */
export function SafetyRedemptionPanel({
  winners,
  snapshots,
  redeemTicketCode,
  onRefresh,
}: SafetyRedemptionPanelProps) {
  const [redeemInput, setRedeemInput] = useState<string>('')
  const [redeemSearch, setRedeemSearch] = useState<string>('')
  const [redeemingCode, setRedeemingCode] = useState<string | null>(null)
  const [confirmRedeemCode, setConfirmRedeemCode] = useState<string | null>(null)
  const [selectedSnapshot, setSelectedSnapshot] = useState<string>(snapshots[0] || '')
  const [snapshotModalOpen, setSnapshotModalOpen] = useState<boolean>(false)
  const [restoreConfirmOpen, setRestoreConfirmOpen] = useState<boolean>(false)
  const [restoring, setRestoring] = useState<boolean>(false)
  const restoringLockRef = useRef<boolean>(false)
  const redeemingLockRef = useRef<boolean>(false)

  const redemptionStats = useMemo(() => {
    let pendingCount = 0
    let redeemedCount = 0
    for (const win of winners) {
      if (win.status === 'valid') pendingCount += 1
      else if (win.status === 'redeemed') redeemedCount += 1
    }
    const activeTotal = pendingCount + redeemedCount
    const progressPercent = activeTotal > 0 ? Math.round((redeemedCount / activeTotal) * 100) : 0
    return { pendingCount, redeemedCount, activeTotal, progressPercent }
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

  const handleRedeemCode = async (rawCode: string, clearInput: boolean) => {
    const normalized = rawCode.trim().toUpperCase()
    if (!normalized || redeemingLockRef.current) return
    redeemingLockRef.current = true
    setRedeemingCode(normalized)
    try {
      const res = await redeemTicketCode(normalized)
      toast.success(`核销成功：${res.display_name} (${res.prize_name})，手机端已实时翻转`)
      setConfirmRedeemCode(null)
      if (clearInput) {
        setRedeemInput('')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '核销失败')
    } finally {
      redeemingLockRef.current = false
      setRedeemingCode(null)
    }
  }

  const handleConfirmRestoreSnapshot = async () => {
    if (restoringLockRef.current) return
    const snap = selectedSnapshot || snapshots[0]
    if (!snap) return
    restoringLockRef.current = true
    setRestoring(true)
    try {
      await requestJson('/api/v1/admin/snapshots/restore', {
        method: 'POST',
        body: JSON.stringify({ snapshot_name: snap }),
      })
      toast.success(`已恢复至快照：${snap}`)
      setRestoreConfirmOpen(false)
      setSnapshotModalOpen(false)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '恢复快照失败')
    } finally {
      restoringLockRef.current = false
      setRestoring(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Card variant="glass">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <div className="flex items-center gap-2.5">
            <CardTitle className="flex items-center gap-2 text-primary">
              <Ticket className="h-4 w-4" />
              门店 / 领奖台 6 位防伪码核销
            </CardTitle>
            <Badge variant="gold" className="mono">
              待核销 {redemptionStats.pendingCount} · 已核销 {redemptionStats.redeemedCount} /{' '}
              {redemptionStats.activeTotal}
            </Badge>
          </div>

          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => setSnapshotModalOpen(true)}
          >
            <History className="h-3.5 w-3.5" />
            断电快照恢复
            {snapshots.length > 0 && (
              <span className="mono text-[11px] opacity-75">({snapshots.length})</span>
            )}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {/* 核销进度条 */}
          <div className="space-y-1.5">
            <div className="h-2 overflow-hidden rounded-full bg-[var(--surface-low)]">
              <div
                className="h-full bg-[linear-gradient(90deg,var(--primary),var(--accent-gold))] transition-all duration-300"
                style={{ width: `${redemptionStats.progressPercent}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>有效待核销 {redemptionStats.pendingCount} 人</span>
              <span className="mono">核销进度 {redemptionStats.progressPercent}%</span>
            </div>
          </div>

          {/* 输码核销 */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Input
              className="mono w-56 uppercase tracking-widest"
              value={redeemInput}
              maxLength={6}
              onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleRedeemCode(redeemInput, true)
              }}
              placeholder="输入 6 位核销码"
            />
            <Button
              type="button"
              disabled={redeemingCode !== null || !redeemInput.trim()}
              onClick={() => void handleRedeemCode(redeemInput, true)}
            >
              <ShieldCheck className="h-4 w-4" />
              {redeemingCode !== null ? '核销中...' : '验证并核销领奖'}
            </Button>
          </div>

          {/* 快捷搜索与一键核销列表 */}
          <div className="space-y-3 border-t border-border/70 pt-3">
            <div className="relative flex items-center gap-2">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={redeemSearch}
                onChange={(e) => setRedeemSearch(e.target.value)}
                placeholder="快捷搜索：输入姓名、幸运编号或 6 位核销码"
                className="pl-8"
              />
              {redeemSearch && (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => setRedeemSearch('')}
                >
                  <X className="h-3.5 w-3.5" />
                  清空
                </Button>
              )}
            </div>

            <div className="max-h-[400px] divide-y divide-border/50 overflow-y-auto pr-1">
              {filteredRedeemWinners.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  {redemptionStats.activeTotal === 0
                    ? '本场暂无中奖核销记录'
                    : '未匹配到符合条件的中奖记录'}
                </div>
              ) : (
                filteredRedeemWinners.map((win) => (
                  <div
                    key={win.win_record_id}
                    className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                  >
                    <div className="min-w-0 truncate">
                      <strong className="text-primary">[{win.prize_name}]</strong>{' '}
                      <span className="font-medium text-foreground">{win.display_name}</span>{' '}
                      <span className="mono text-xs text-muted-foreground">
                        {win.lucky_number} · 核销码 {win.redemption_code}
                      </span>
                    </div>

                    {win.status === 'valid' ? (
                      confirmRedeemCode === win.redemption_code ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            disabled={redeemingCode !== null}
                            onClick={() => void handleRedeemCode(win.redemption_code, false)}
                          >
                            {redeemingCode === win.redemption_code ? '核销中...' : '确认核销?'}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={redeemingCode !== null}
                            onClick={() => setConfirmRedeemCode(null)}
                          >
                            取消
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          disabled={redeemingCode !== null}
                          onClick={() => setConfirmRedeemCode(win.redemption_code)}
                          className="shrink-0"
                        >
                          立即核销
                        </Button>
                      )
                    ) : (
                      <Badge variant="success" className="shrink-0 gap-1">
                        <CheckCircle2 className="h-3 w-3" />
                        {getWinnerStatusLabel(win.status)}
                      </Badge>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 断电快照恢复弹窗（与高频核销台彻底隔离） */}
      <Dialog open={snapshotModalOpen} onOpenChange={setSnapshotModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              断电快照恢复
            </DialogTitle>
            <DialogDescription>
              恢复快照将覆盖当前未备份进度。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label>选择要恢复的历史快照</Label>
            <Select
              value={selectedSnapshot}
              onValueChange={setSelectedSnapshot}
              disabled={snapshots.length === 0 || restoring}
            >
              <SelectTrigger className="mono text-xs">
                <SelectValue placeholder="暂无可用快照" />
              </SelectTrigger>
              <SelectContent>
                {snapshots.map((snap) => (
                  <SelectItem key={snap} value={snap} className="mono text-xs">
                    {snap}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={restoring}
              onClick={() => setSnapshotModalOpen(false)}
            >
              关闭
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={snapshots.length === 0 || restoring}
              onClick={() => setRestoreConfirmOpen(true)}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              恢复至此快照
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 恢复快照最终二次确认 */}
      <AlertDialog open={restoreConfirmOpen} onOpenChange={setRestoreConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认回滚全场数据至历史快照？</AlertDialogTitle>
            <AlertDialogDescription>
              即将恢复快照 <span className="mono text-foreground">{selectedSnapshot}</span>
              ，当前尚未备份的开奖与核销进度将被覆盖，此操作不可撤销。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restoring}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={restoring}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmRestoreSnapshot()
              }}
              variant="destructive"
            >
              {restoring ? '正在恢复...' : '确认回滚快照'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
