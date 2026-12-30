import { type ChangeEvent, useMemo, useRef, useState } from 'react'
import {
  ImagePlus,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Trophy,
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
  CardContent,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/components/ui'
import { useRaffleController } from '@/hooks/use-raffle-controller'
import { uploadMediaAsset } from '@/services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '@/types/domain'
import { getVisualThemeLabel, getWinnerStatusLabel } from '@/utils/labels'
import { SafetyRedemptionPanel } from './safety-redemption-panel'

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
 * 导播奖项开奖与应急补抽面板（首屏聚焦开奖台，新建/编辑收进 Dialog 弹窗，补抽独立子页签）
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
    resetPrize,
    resetAllRaffle,
    executeDraw,
    forfeitAndRedraw,
    redeemTicketCode,
  } = useRaffleController(onRefresh)

  // 奖项新建 / 编辑共用弹窗状态
  const [prizeDialogOpen, setPrizeDialogOpen] = useState<boolean>(false)
  const [editingPrize, setEditingPrize] = useState<PrizeTierItem | null>(null)
  const [formName, setFormName] = useState<string>('特等奖')
  const [formRewardDesc, setFormRewardDesc] = useState<string>('旗舰笔记本电脑')
  const [formQuotaDraft, setFormQuotaDraft] = useState<string>('3')
  const [formBatchDraft, setFormBatchDraft] = useState<string>('1')
  const [formTargetGroup, setFormTargetGroup] = useState<string>('')
  const [formAllowRepeatWin, setFormAllowRepeatWin] = useState<boolean>(false)
  const [formTheme, setFormTheme] = useState<VisualTheme>('sphere_3d')
  const [formImageUrl, setFormImageUrl] = useState<string>('')
  const [formValidationError, setFormValidationError] = useState<string>('')
  const [uploadingImage, setUploadingImage] = useState<boolean>(false)
  const [savingForm, setSavingForm] = useState<boolean>(false)

  // 抽取池过滤与高危确认状态
  const [requireOnline, setRequireOnline] = useState<boolean>(false)
  const [onlySurvivors, setOnlySurvivors] = useState<boolean>(false)
  const [deletingPrizeId, setDeletingPrizeId] = useState<number | null>(null)
  const [pendingDeletePrize, setPendingDeletePrize] = useState<PrizeTierItem | null>(null)
  const [resettingPrizeId, setResettingPrizeId] = useState<number | null>(null)
  const [pendingResetPrize, setPendingResetPrize] = useState<PrizeTierItem | null>(null)
  const [resettingAll, setResettingAll] = useState<boolean>(false)
  const [pendingResetAll, setPendingResetAll] = useState<boolean>(false)
  const [pendingForfeitWinner, setPendingForfeitWinner] = useState<WinnerAdmin | null>(null)
  const [forfeitingId, setForfeitingId] = useState<number | null>(null)

  const prizeImageInputRef = useRef<HTMLInputElement | null>(null)
  const forfeitingLockRef = useRef<boolean>(false)

  const validWinnersCount = useMemo(
    () => winners.filter((w) => w.status === 'valid').length,
    [winners],
  )

  const winCountByPrizeId = useMemo(() => {
    const counts = new Map<number, number>()
    for (const win of winners) {
      counts.set(win.prize_tier_id, (counts.get(win.prize_tier_id) ?? 0) + 1)
    }
    return counts
  }, [winners])

  if (mode === 'safety') {
    return (
      <SafetyRedemptionPanel
        winners={winners}
        snapshots={snapshots}
        redeemTicketCode={redeemTicketCode}
        onRefresh={onRefresh}
      />
    )
  }

  const openCreateDialog = () => {
    setEditingPrize(null)
    setFormName('')
    setFormRewardDesc('')
    setFormQuotaDraft('3')
    setFormBatchDraft('1')
    setFormTargetGroup('')
    setFormAllowRepeatWin(false)
    setFormTheme('sphere_3d')
    setFormImageUrl('')
    setFormValidationError('')
    setPrizeDialogOpen(true)
  }

  const openEditDialog = (tier: PrizeTierItem) => {
    setEditingPrize(tier)
    setFormName(tier.name)
    setFormRewardDesc(tier.reward_desc)
    setFormQuotaDraft(String(tier.total_quota))
    setFormBatchDraft(String(tier.batch_size))
    setFormTargetGroup(tier.target_group || '')
    setFormAllowRepeatWin(tier.allow_repeat_win)
    setFormTheme(tier.visual_theme)
    setFormImageUrl(tier.image_url || '')
    setFormValidationError('')
    setPrizeDialogOpen(true)
  }

  const handleUploadPrizeImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setUploadingImage(true)
    try {
      const uploaded = await uploadMediaAsset(file, 'image')
      setFormImageUrl(uploaded.url)
      toast.success(`已上传奖品实物图：${uploaded.filename}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '上传奖品实物图失败')
    } finally {
      setUploadingImage(false)
    }
  }

  const handleSubmitPrizeForm = async () => {
    if (savingForm) return
    if (!formName.trim()) {
      setFormValidationError('请输入奖项名称')
      return
    }
    const parsed = validatePrizeQuotaDrafts(formQuotaDraft, formBatchDraft)
    if (parsed.error) {
      setFormValidationError(parsed.error)
      return
    }
    if (editingPrize && parsed.totalQuota < editingPrize.drawn_count) {
      setFormValidationError(`总名额不能小于已抽出人数（${editingPrize.drawn_count} 人）`)
      return
    }
    setSavingForm(true)
    setFormValidationError('')
    try {
      if (editingPrize) {
        await updatePrize(editingPrize.id, {
          name: formName.trim(),
          reward_desc: formRewardDesc.trim(),
          total_quota: parsed.totalQuota,
          batch_size: parsed.batchSize,
          allow_repeat_win: formAllowRepeatWin,
          target_group: formTargetGroup.trim() || null,
          visual_theme: formTheme,
          image_url: formImageUrl || null,
        })
        toast.success(`已保存奖项修改：${formName.trim()}`)
      } else {
        await createPrize({
          name: formName.trim(),
          reward_desc: formRewardDesc.trim(),
          total_quota: parsed.totalQuota,
          batch_size: parsed.batchSize,
          allow_repeat_win: formAllowRepeatWin,
          target_group: formTargetGroup.trim() || undefined,
          visual_theme: formTheme,
          image_url: formImageUrl || null,
        })
        toast.success(`已新增奖项：${formName.trim()}`)
      }
      setPrizeDialogOpen(false)
    } catch (err) {
      const message = err instanceof Error ? err.message : '保存奖项失败'
      setFormValidationError(message)
      toast.error(message)
    } finally {
      setSavingForm(false)
    }
  }

  const handleConfirmDeletePrize = async () => {
    if (!pendingDeletePrize || deletingPrizeId !== null) return
    const tier = pendingDeletePrize
    setDeletingPrizeId(tier.id)
    try {
      await deletePrize(tier.id)
      setPendingDeletePrize(null)
      toast.success(`已删除奖项：${tier.name}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除奖项失败')
    } finally {
      setDeletingPrizeId(null)
    }
  }

  const handleConfirmResetPrize = async () => {
    if (!pendingResetPrize || resettingPrizeId !== null) return
    const tier = pendingResetPrize
    setResettingPrizeId(tier.id)
    try {
      const res = await resetPrize(tier.id)
      setPendingResetPrize(null)
      toast.success(`已清空「${tier.name}」的 ${res.cleared_count} 条中奖记录并释放全部名额`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '清空释放奖项失败')
    } finally {
      setResettingPrizeId(null)
    }
  }

  const handleConfirmResetAllRaffle = async () => {
    if (resettingAll) return
    setResettingAll(true)
    try {
      const res = await resetAllRaffle()
      setPendingResetAll(false)
      toast.success(`已清空本场全部 ${res.cleared_count} 条中奖记录并释放所有奖项名额`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '清空全部中奖记录失败')
    } finally {
      setResettingAll(false)
    }
  }

  const handleDraw = async (prizeId: number) => {
    if (onlySurvivors && survivorIds.length === 0) {
      toast.warning('当前没有一站到底幸存者，无法按幸存者池开奖')
      return
    }
    try {
      await executeDraw({
        prize_tier_id: prizeId,
        require_currently_online: requireOnline,
        candidate_participant_ids: onlySurvivors ? survivorIds : undefined,
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '开奖失败')
    }
  }

  const handleConfirmForfeitAndRedraw = async () => {
    if (!pendingForfeitWinner || forfeitingLockRef.current) return
    const target = pendingForfeitWinner
    forfeitingLockRef.current = true
    setForfeitingId(target.win_record_id)
    try {
      const replacement = await forfeitAndRedraw(target.win_record_id, requireOnline)
      setPendingForfeitWinner(null)
      toast.success(`已补抽新中奖者：${replacement.display_name} (${replacement.lucky_number})`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '作废补抽失败')
    } finally {
      forfeitingLockRef.current = false
      setForfeitingId(null)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Tabs defaultValue="prizes">
        {/* 顶部操作条：左侧子页签，右侧新建奖项主按钮 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="prizes">
              <Trophy className="h-3.5 w-3.5" />
              奖项开奖台
              <Badge variant="secondary" className="mono ml-0.5 px-1.5 py-0 text-[10px]">
                {prizes.length}
              </Badge>
            </TabsTrigger>
            <TabsTrigger value="redraw">
              <Sparkles className="h-3.5 w-3.5" />
              中奖记录与应急补抽
              {validWinnersCount > 0 && (
                <Badge variant="gold" className="mono ml-0.5 px-1.5 py-0 text-[10px]">
                  {validWinnersCount}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="flex flex-wrap items-center gap-2">
            {winners.length > 0 && (
              <Button
                type="button"
                variant="destructive"
                disabled={resettingAll || drawing}
                onClick={() => setPendingResetAll(true)}
              >
                <RotateCcw className="h-4 w-4" />
                清空全部中奖
              </Button>
            )}
            <Button type="button" onClick={openCreateDialog}>
              <Plus className="h-4 w-4" />
              新建奖项
            </Button>
          </div>
        </div>

        {/* 子页签 1：首屏直达奖项开奖台 */}
        <TabsContent value="prizes" className="space-y-3">
          {/* 紧凑的抽取池过滤条 */}
          <Card variant="glass" className="flex flex-wrap items-center gap-5 rounded-xl px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Switch
                id="require-online"
                checked={requireOnline}
                onCheckedChange={setRequireOnline}
              />
              <Label htmlFor="require-online" className="cursor-pointer text-foreground">
                仅抽当前实时在线手机
              </Label>
            </div>
            <div className="flex items-center gap-2">
              <Switch
                id="only-survivors"
                checked={onlySurvivors}
                onCheckedChange={setOnlySurvivors}
              />
              <Label htmlFor="only-survivors" className="cursor-pointer text-foreground">
                仅从一站到底幸存者（{survivorIds.length} 人）中抽取
              </Label>
            </div>
          </Card>

          {/* 奖项开奖列表 */}
          <Card variant="glass" className="overflow-hidden">
            {prizes.length === 0 ? (
              <div className="flex flex-col items-center gap-3 p-10 text-center">
                <Trophy className="h-8 w-8 text-primary/50" />
                <div className="text-sm font-semibold text-foreground">暂无奖项</div>
                <Button type="button" size="sm" onClick={openCreateDialog}>
                  <Plus className="h-3.5 w-3.5" />
                  新建奖项
                </Button>
              </div>
            ) : (
              <div className="divide-y divide-border/60">
                {prizes.map((tier) => {
                  const exhausted = tier.drawn_count >= tier.total_quota
                  const prizeWinCount = winCountByPrizeId.get(tier.id) ?? 0
                  const hasAnyWins = tier.drawn_count > 0 || prizeWinCount > 0
                  const progressPct =
                    tier.total_quota > 0
                      ? Math.min(100, Math.round((tier.drawn_count / tier.total_quota) * 100))
                      : 0
                  return (
                    <div
                      key={tier.id}
                      className="flex flex-wrap items-center justify-between gap-4 p-4 transition-colors hover:bg-[var(--surface-low)]/45"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3.5">
                        {tier.image_url ? (
                          <img
                            src={tier.image_url}
                            alt={`${tier.name}奖品图`}
                            className="h-12 w-12 shrink-0 rounded-xl border border-[var(--border-subtle)] object-cover"
                          />
                        ) : (
                          <div className="grid h-12 w-12 shrink-0 place-items-center rounded-xl border border-border bg-[var(--surface-low)] text-primary/70">
                            <Trophy className="h-5 w-5" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[15px] font-bold text-foreground">
                              {tier.name}
                            </span>
                            {tier.reward_desc && (
                              <span className="text-[13px] text-muted-foreground">
                                {tier.reward_desc}
                              </span>
                            )}
                            {tier.target_group && (
                              <Badge variant="gold">限分组: {tier.target_group}</Badge>
                            )}
                            {tier.allow_repeat_win && (
                              <Badge variant="secondary">可叠加中奖</Badge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="mono text-xs text-muted-foreground">
                              进度 {tier.drawn_count} / {tier.total_quota} · 单次抽 {tier.batch_size}{' '}
                              人 · {getVisualThemeLabel(tier.visual_theme)}
                            </span>
                            <div className="hidden h-1.5 w-24 overflow-hidden rounded-full bg-[var(--surface-low)] sm:block">
                              <div
                                className="h-full bg-[linear-gradient(90deg,var(--primary),var(--accent-gold))]"
                                style={{ width: `${progressPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => openEditDialog(tier)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          编辑
                        </Button>
                        {hasAnyWins && (
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            disabled={resettingPrizeId !== null || drawing}
                            onClick={() => setPendingResetPrize(tier)}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            清空释放
                          </Button>
                        )}
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={deletingPrizeId !== null}
                          onClick={() => setPendingDeletePrize(tier)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          删除
                        </Button>
                        <Button
                          type="button"
                          disabled={drawing || exhausted}
                          onClick={() => void handleDraw(tier.id)}
                          className="min-w-[100px]"
                        >
                          <Play className="h-3.5 w-3.5" />
                          {exhausted ? '已抽完' : '立即开奖'}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </Card>
        </TabsContent>

        {/* 子页签 2：本场中奖记录与应急补抽 */}
        <TabsContent value="redraw">
          <Card variant="glass">
            <CardContent className="p-4">
              {winners.length === 0 ? (
                <div className="py-10 text-center text-xs text-muted-foreground">
                  暂无中奖记录
                </div>
              ) : (
                <div className="max-h-[440px] divide-y divide-border/50 overflow-y-auto pr-1">
                  {winners.map((win) => (
                    <div
                      key={win.win_record_id}
                      className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                    >
                      <span className="min-w-0 truncate">
                        <strong className="text-primary">[{win.prize_name}]</strong>{' '}
                        <span className="font-medium text-foreground">{win.display_name}</span>{' '}
                        <span className="mono text-xs text-muted-foreground">
                          ({win.lucky_number} · 核销码 {win.redemption_code})
                        </span>
                      </span>
                      {win.status === 'valid' ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          disabled={forfeitingId !== null}
                          onClick={() => setPendingForfeitWinner(win)}
                          className="shrink-0"
                        >
                          <RotateCcw className="h-3 w-3" />
                          {forfeitingId === win.win_record_id ? '补抽中...' : '缺席作废并补抽'}
                        </Button>
                      ) : (
                        <Badge
                          variant={win.status === 'redeemed' ? 'success' : 'secondary'}
                          className="shrink-0"
                        >
                          {getWinnerStatusLabel(win.status)}
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 新建 / 编辑奖项共用弹窗 */}
      <Dialog open={prizeDialogOpen} onOpenChange={setPrizeDialogOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingPrize ? `编辑奖项：${editingPrize.name}` : '新建奖项'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prize-form-name">奖项名称 *</Label>
                <Input
                  id="prize-form-name"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  placeholder="例如：特等奖 / 一等奖"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prize-form-desc">奖品描述</Label>
                <Input
                  id="prize-form-desc"
                  value={formRewardDesc}
                  onChange={(e) => setFormRewardDesc(e.target.value)}
                  placeholder="例如：旗舰笔记本电脑 / 现金红包"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="prize-form-quota">总名额 *</Label>
                <Input
                  id="prize-form-quota"
                  type="text"
                  inputMode="numeric"
                  value={formQuotaDraft}
                  onChange={(e) => {
                    setFormQuotaDraft(e.target.value)
                    if (formValidationError) setFormValidationError('')
                  }}
                  placeholder="总名额"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="prize-form-batch">单次抽取人数 *</Label>
                <Input
                  id="prize-form-batch"
                  type="text"
                  inputMode="numeric"
                  value={formBatchDraft}
                  onChange={(e) => {
                    setFormBatchDraft(e.target.value)
                    if (formValidationError) setFormValidationError('')
                  }}
                  placeholder="单次抽"
                />
              </div>
              <div className="space-y-1.5">
                <Label>大屏视觉模式</Label>
                <Select value={formTheme} onValueChange={(v) => setFormTheme(v as VisualTheme)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sphere_3d">{getVisualThemeLabel('sphere_3d')}</SelectItem>
                    <SelectItem value="helix_3d">{getVisualThemeLabel('helix_3d')}</SelectItem>
                    <SelectItem value="grid_3d">{getVisualThemeLabel('grid_3d')}</SelectItem>
                    <SelectItem value="slot_machine">
                      {getVisualThemeLabel('slot_machine')}
                    </SelectItem>
                    <SelectItem value="marquee_grid">
                      {getVisualThemeLabel('marquee_grid')}
                    </SelectItem>
                    <SelectItem value="lucky_wheel">{getVisualThemeLabel('lucky_wheel')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="prize-form-group">定向抽取分组（选填）</Label>
                <Input
                  id="prize-form-group"
                  value={formTargetGroup}
                  onChange={(e) => setFormTargetGroup(e.target.value)}
                  placeholder="留空则从全员池抽取"
                />
              </div>
              <div className="flex items-end pb-1">
                <div className="flex w-full items-center justify-between rounded-lg border border-border bg-[var(--surface-low)]/70 px-3 py-2">
                  <Label htmlFor="prize-form-repeat" className="cursor-pointer text-foreground">
                    允许跨奖叠加中奖（阳光普照）
                  </Label>
                  <Switch
                    id="prize-form-repeat"
                    checked={formAllowRepeatWin}
                    onCheckedChange={setFormAllowRepeatWin}
                  />
                </div>
              </div>
            </div>

            {/* 奖品实物图上传 */}
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-[var(--surface-low)]/60 p-3">
              <div className="flex items-center gap-3">
                {formImageUrl ? (
                  <img
                    src={formImageUrl}
                    alt="奖品实物图预览"
                    className="h-11 w-11 rounded-lg border border-[var(--border-subtle)] object-cover"
                  />
                ) : (
                  <div className="grid h-11 w-11 place-items-center rounded-lg border border-dashed border-[var(--border-subtle)] text-[10px] text-muted-foreground">
                    无配图
                  </div>
                )}
                <div>
                  <div className="text-xs font-semibold text-foreground">奖品配图（选填）</div>
                </div>
              </div>
              <input
                ref={prizeImageInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadPrizeImage(e)}
                className="hidden"
              />
              <div className="flex items-center gap-1.5">
                {formImageUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => setFormImageUrl('')}
                  >
                    <X className="h-3.5 w-3.5" />
                    清除
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={uploadingImage}
                  onClick={() => prizeImageInputRef.current?.click()}
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {uploadingImage ? '上传中...' : formImageUrl ? '更换图片' : '上传图片'}
                </Button>
              </div>
            </div>

            {formValidationError && (
              <div className="text-xs text-destructive">{formValidationError}</div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              disabled={savingForm}
              onClick={() => setPrizeDialogOpen(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              disabled={savingForm || uploadingImage}
              onClick={() => void handleSubmitPrizeForm()}
            >
              {savingForm ? '保存中...' : editingPrize ? '保存修改' : '确认创建奖项'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除奖项二次确认 */}
      <AlertDialog
        open={pendingDeletePrize !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeletePrize(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认删除奖项「{pendingDeletePrize?.name}」？</AlertDialogTitle>
            <AlertDialogDescription>
              删除后不可恢复，请确认是否继续。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deletingPrizeId !== null}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingPrizeId !== null}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmDeletePrize()
              }}
              variant="destructive"
            >
              {deletingPrizeId !== null ? '删除中...' : '确认删除'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 清空并释放单个奖项名额二次确认 */}
      <AlertDialog
        open={pendingResetPrize !== null}
        onOpenChange={(open) => {
          if (!open) setPendingResetPrize(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              确认清空并释放「{pendingResetPrize?.name}」的全部中奖记录？
            </AlertDialogTitle>
            <AlertDialogDescription>
              将清除该奖项已产生的{' '}
              <strong className="text-foreground">
                {pendingResetPrize ? (winCountByPrizeId.get(pendingResetPrize.id) ?? 0) : 0}
              </strong>{' '}
              条中奖记录（含已核销与已作废），名额立即归零可重新开奖或删除奖项。清空前系统会自动保存一份快照，必要时可在核销台回滚。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resettingPrizeId !== null}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={resettingPrizeId !== null}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmResetPrize()
              }}
              variant="destructive"
            >
              {resettingPrizeId !== null ? '清空中...' : '确认清空释放'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 一键清空本场全部中奖记录二次确认 */}
      <AlertDialog open={pendingResetAll} onOpenChange={setPendingResetAll}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认清空本场全部中奖记录并释放所有奖项？</AlertDialogTitle>
            <AlertDialogDescription>
              将清除本场所有奖项共{' '}
              <strong className="text-foreground">{winners.length}</strong>{' '}
              条中奖记录（含已核销与已作废），所有奖项名额将全部归零并恢复可抽状态，嘉宾名单与奖项配置会保留。清空前系统会自动备份快照，支持在核销台一键回滚。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={resettingAll}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={resettingAll}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmResetAllRaffle()
              }}
              variant="destructive"
            >
              {resettingAll ? '清空中...' : '确认清空全部中奖'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 缺席作废并补抽二次确认 */}
      <AlertDialog
        open={pendingForfeitWinner !== null}
        onOpenChange={(open) => {
          if (!open) setPendingForfeitWinner(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认作废并立即补抽 1 人？</AlertDialogTitle>
            <AlertDialogDescription>
              将 <strong className="text-foreground">{pendingForfeitWinner?.display_name}</strong>（
              {pendingForfeitWinner?.prize_name}）标记为缺席作废，并从奖池即时补抽 1 位新中奖者。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={forfeitingId !== null}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={forfeitingId !== null}
              onClick={(e) => {
                e.preventDefault()
                void handleConfirmForfeitAndRedraw()
              }}
              variant="destructive"
            >
              {forfeitingId !== null ? '补抽中...' : '确认作废并补抽'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
