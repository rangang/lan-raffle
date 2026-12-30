import { type ChangeEvent, useRef, useState } from 'react'
import {
  Banknote,
  Eye,
  Flame,
  Gift,
  HelpCircle,
  ImagePlus,
  LayoutGrid,
  MessageSquareHeart,
  Play,
  RotateCcw,
  Sparkles,
  Swords,
  Vote,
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
  CardHeader,
  CardTitle,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from '@/components/ui'
import { cn } from '@/lib/utils'
import { requestJson, uploadMediaAsset } from '@/services/api-client'
import type { ActiveGameType, StageGameState } from '@/types/domain'
import { getGamePhaseLabel, getGameTypeLabel } from '@/utils/labels'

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
type GameCardId = Exclude<ActiveGameType, 'idle'>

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
 * 六大千人互动游戏导播切场面板（顶部 6 宫格选择器 + 下方单游戏聚焦控台，一屏完成全部切场）
 * @param props 当前游戏状态与刷新回调
 * @returns 游戏导播面板
 */
export function GameDirectorPanel({ game, onRefresh }: GameDirectorPanelProps) {
  const [selectedGame, setSelectedGame] = useState<GameCardId>(() =>
    game.active_game === 'idle' ? 'survivor_quiz' : game.active_game,
  )

  const [questionPrompt, setQuestionPrompt] = useState<string>('公司成立于哪一年？')
  const [optionsText, setOptionsText] = useState<string>('2018年,2020年,2022年,2024年')
  const [correctIndex, setCorrectIndex] = useState<number>(1)
  const [bagQuota, setBagQuota] = useState<number>(20)

  const [qualifyTopN, setQualifyTopN] = useState<number>(10)
  const [cashFinalsOnly, setCashFinalsOnly] = useState<boolean>(false)

  const [majorityPrompt, setMajorityPrompt] = useState<string>('聚餐桌上最快被抢光的是哪道菜？')
  const [majorityOptionsText, setMajorityOptionsText] = useState<string>('烤鸭,酸菜鱼,小龙虾,红烧肉')

  const [mosaicPuzzleKey, setMosaicPuzzleKey] = useState<MosaicPuzzleKey>('coffee')
  const [mosaicPrompt, setMosaicPrompt] = useState<string>(MOSAIC_PRESETS.coffee.prompt)
  const [mosaicOptionsText, setMosaicOptionsText] = useState<string>(
    MOSAIC_PRESETS.coffee.optionsText,
  )
  const [mosaicCorrectIndex, setMosaicCorrectIndex] = useState<number>(
    MOSAIC_PRESETS.coffee.correctIndex,
  )
  const [mosaicImageUrl, setMosaicImageUrl] = useState<string>('')
  const [uploadingMosaic, setUploadingMosaic] = useState<boolean>(false)
  const mosaicFileInputRef = useRef<HTMLInputElement | null>(null)

  const [resetDialogOpen, setResetDialogOpen] = useState<boolean>(false)
  const [busy, setBusy] = useState<boolean>(false)
  const busyRef = useRef<boolean>(false)

  const sendCommand = async (body: Record<string, unknown>, successText: string) => {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    try {
      await requestJson('/api/v1/admin/game/command', {
        method: 'POST',
        body: JSON.stringify(body),
      })
      toast.success(successText)
      await onRefresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '游戏指令执行失败')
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
      toast.error('请至少填写 2 个逗号分隔的选项')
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
      toast.warning('当前尚无已晋级决赛名单，请先取消勾选并完成一轮初赛晋级')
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
      toast.error('请填写灵魂拷问或节目名称')
      return
    }
    const opts = majorityOptionsText
      .split(/[,，]/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6)
    if (opts.length < 2) {
      toast.error('心有灵犀请至少填写 2 个逗号分隔的选项（最多 6 个）')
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
    try {
      const uploaded = await uploadMediaAsset(file, 'image')
      setMosaicImageUrl(uploaded.url)
      toast.success(`已上传马赛克猜图照片：${uploaded.filename}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '上传自定义猜图照片失败')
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
      toast.error('马赛克猜图请至少填写 2 个逗号分隔的选项（最多 4 个）')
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

  const gameCards: Array<{
    id: GameCardId
    title: string
    metric: string
    icon: typeof HelpCircle
  }> = [
    {
      id: 'survivor_quiz',
      title: '一站到底',
      metric: `幸存 ${game.survivor_count} 人`,
      icon: HelpCircle,
    },
    {
      id: 'tug_of_war',
      title: '红蓝大拔河',
      metric: `红 ${game.red_score} : 蓝 ${game.blue_score}`,
      icon: Swords,
    },
    {
      id: 'barrage_lucky_bag',
      title: '弹幕 & 福袋雨',
      metric: `余 ${game.remaining_lucky_bags} 个`,
      icon: MessageSquareHeart,
    },
    {
      id: 'cash_rush',
      title: '疯狂数钞票',
      metric: `累计 ${game.cash_total} 张`,
      icon: Banknote,
    },
    {
      id: 'majority_vote',
      title: '心有灵犀',
      metric: `已投 ${majorityTotalVotes} 票`,
      icon: Vote,
    },
    {
      id: 'mosaic_reveal',
      title: '马赛克揭秘',
      metric: `清晰 ${Math.round((game.mosaic_progress || 0) * 100)}%`,
      icon: LayoutGrid,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      {/* 顶部全局状态与切回主舞台控制栏 */}
      <Card variant="glass" className="flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3">
        <div className="flex items-center gap-2 text-sm font-bold text-primary">
          <Flame className="h-4 w-4" />
          <span>当前舞台：</span>
          <Badge variant="gold">
            {getGameTypeLabel(game.active_game)} · {getGamePhaseLabel(game.phase)}
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={busy}
            onClick={() => void sendCommand({ action: 'reset_to_idle' }, '已切回 3D 星球主舞台')}
          >
            <Sparkles className="h-3.5 w-3.5" />
            切回 3D 星河主舞台
          </Button>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={() => setResetDialogOpen(true)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            清空积分 / 重置空闲
          </Button>
        </div>
      </Card>

      {/* 6 宫格游戏切换选择器 */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {gameCards.map((item) => {
          const Icon = item.icon
          const selected = selectedGame === item.id
          const isOnAir = game.active_game === item.id
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSelectedGame(item.id)}
              className={cn(
                'relative flex cursor-pointer flex-col gap-1.5 rounded-xl border p-3 text-left transition-all',
                selected
                  ? 'velvet-rim-card ring-1 ring-primary'
                  : 'velvet-surface hover:border-[var(--border-subtle)]',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[13px] font-bold text-foreground">
                  <Icon className="h-4 w-4 text-primary" />
                  {item.title}
                </span>
                {isOnAir && (
                  <Badge variant="destructive" className="px-1.5 py-0 text-[9px]">
                    进行中
                  </Badge>
                )}
              </div>
              <div className="mono text-[11px] text-muted-foreground">{item.metric}</div>
            </button>
          )
        })}
      </div>

      {/* 单游戏聚焦控台 */}
      {selectedGame === 'survivor_quiz' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <HelpCircle className="h-4 w-4 text-primary" />
                一站到底
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              当前幸存 {game.survivor_count} 人
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>题目内容</Label>
                <Input
                  value={questionPrompt}
                  onChange={(e) => setQuestionPrompt(e.target.value)}
                  placeholder="题目内容"
                />
              </div>
              <div className="space-y-1.5">
                <Label>选项列表（逗号分隔 2~4 个）</Label>
                <Input
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder="逗号分隔 2~4 个选项"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Select
                value={String(correctIndex)}
                onValueChange={(v) => setCorrectIndex(Number(v))}
              >
                <SelectTrigger className="w-36">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">正确答案 A</SelectItem>
                  <SelectItem value="1">正确答案 B</SelectItem>
                  <SelectItem value="2">正确答案 C</SelectItem>
                  <SelectItem value="3">正确答案 D</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handlePushQuiz()}
              >
                <Play className="h-3.5 w-3.5" />
                推送题目上屏
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendCommand({ action: 'quiz_reveal_answer' }, '已揭晓答案并淘汰未答对观众')
                }
              >
                <Eye className="h-3.5 w-3.5" />
                揭晓答案并淘汰
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {selectedGame === 'tug_of_war' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Swords className="h-4 w-4 text-primary" />
                红蓝阵营大拔河
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              红方 {game.red_score} : 蓝方 {game.blue_score}
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-2.5 pt-2">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void sendCommand({ action: 'tug_start', duration_sec: 30 }, '红蓝大拔河已鸣哨开赛')
              }
            >
              <Play className="h-3.5 w-3.5" />
              开始 30 秒拔河
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendCommand(
                  { action: 'tug_finish', double_winner_camp_weight: true },
                  '拔河已结算，胜方全员解锁双倍抽奖权重',
                )
              }
            >
              吹哨结算并加权
            </Button>
          </CardContent>
        </Card>
      )}

      {selectedGame === 'barrage_lucky_bag' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquareHeart className="h-4 w-4 text-primary" />
                星光弹幕墙 &amp; 天降福袋雨
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              剩余福袋 {game.remaining_lucky_bags} 个
            </Badge>
          </CardHeader>
          <CardContent className="flex flex-wrap items-end gap-3 pt-1">
            <div className="space-y-1.5">
              <Label htmlFor="bag-quota-input">本轮投放福袋总数</Label>
              <Input
                id="bag-quota-input"
                type="number"
                min={1}
                value={bagQuota}
                onChange={(e) => setBagQuota(Number(e.target.value) || 10)}
                className="mono w-32"
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void sendCommand(
                  { action: 'lucky_bag_start', bag_reward_quota: bagQuota },
                  `已开启 ${bagQuota} 份天降福袋雨`,
                )
              }
            >
              <Gift className="h-3.5 w-3.5" />
              撒福袋雨
            </Button>
            <Button
              type="button"
              disabled={busy}
              onClick={() =>
                void sendCommand({ action: 'freeze_barrage_draw' }, '已定格幸运弹幕锦鲤')
              }
            >
              定格弹幕抽锦鲤
            </Button>
          </CardContent>
        </Card>
      )}

      {selectedGame === 'cash_rush' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Banknote className="h-4 w-4 text-primary" />
                疯狂数钞票
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              累计 {game.cash_total} 张 · 决赛池 {game.cash_finalist_ids.length} 人
            </Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-5 text-xs">
              <div className="flex items-center gap-2">
                <Label htmlFor="qualify-top-n">结算晋级名额</Label>
                <Input
                  id="qualify-top-n"
                  type="number"
                  min={1}
                  max={500}
                  value={qualifyTopN}
                  onChange={(e) => setQualifyTopN(Number(e.target.value) || 10)}
                  className="mono h-8 w-24"
                />
              </div>
              <div className="flex items-center gap-2">
                <Switch
                  id="cash-finals-only"
                  checked={cashFinalsOnly}
                  onCheckedChange={setCashFinalsOnly}
                />
                <Label htmlFor="cash-finals-only" className="cursor-pointer text-foreground">
                  仅限已晋级决赛名单参与（当前 {game.cash_finalist_ids.length} 人）
                </Label>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleStartCashRush()}
              >
                <Play className="h-3.5 w-3.5" />
                开始数钞冲刺
              </Button>
              <Button type="button" disabled={busy} onClick={() => void handleFinishCashRush()}>
                吹哨结算并晋级
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {selectedGame === 'majority_vote' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Vote className="h-4 w-4 text-primary" />
                心有灵犀 · 多数派
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              已收集 {majorityTotalVotes} 票
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>灵魂拷问或节目名称</Label>
                <Input
                  value={majorityPrompt}
                  onChange={(e) => setMajorityPrompt(e.target.value)}
                  placeholder="灵魂拷问或节目名称"
                />
              </div>
              <div className="space-y-1.5">
                <Label>投票选项（逗号分隔 2~6 个）</Label>
                <Input
                  value={majorityOptionsText}
                  onChange={(e) => setMajorityOptionsText(e.target.value)}
                  placeholder="逗号分隔 2~6 个选项"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handlePushMajorityTopic()}
              >
                <Play className="h-3.5 w-3.5" />
                发起全场投票
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendCommand({ action: 'majority_reveal' }, '已揭晓多数派赢家与全场显眼包')
                }
              >
                <Eye className="h-3.5 w-3.5" />
                揭晓多数派与显眼包
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {selectedGame === 'mosaic_reveal' && (
        <Card variant="velvet">
          <CardHeader className="flex-row items-center justify-between space-y-0 pb-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <LayoutGrid className="h-4 w-4 text-primary" />
                马赛克大揭秘
              </CardTitle>
            </div>
            <Badge variant="gold" className="mono">
              清晰度 {Math.round((game.mosaic_progress || 0) * 100)}%
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[160px_1fr]">
              <div className="space-y-1.5">
                <Label>内置矢量谜题</Label>
                <Select
                  value={mosaicPuzzleKey}
                  onValueChange={(v) => handleSelectMosaicPuzzle(v as MosaicPuzzleKey)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="coffee">拿铁咖啡</SelectItem>
                    <SelectItem value="rocket">航天火箭</SelectItem>
                    <SelectItem value="guitar">古典吉他</SelectItem>
                    <SelectItem value="diamond">玫瑰金钻石</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>猜图题目提示</Label>
                <Input
                  value={mosaicPrompt}
                  onChange={(e) => setMosaicPrompt(e.target.value)}
                  placeholder="猜图题目提示"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_150px]">
              <div className="space-y-1.5">
                <Label>猜图选项（逗号分隔 2~4 个）</Label>
                <Input
                  value={mosaicOptionsText}
                  onChange={(e) => setMosaicOptionsText(e.target.value)}
                  placeholder="逗号分隔 2~4 个选项"
                />
              </div>
              <div className="space-y-1.5">
                <Label>正确答案</Label>
                <Select
                  value={String(mosaicCorrectIndex)}
                  onValueChange={(v) => setMosaicCorrectIndex(Number(v))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">正确答案 A</SelectItem>
                    <SelectItem value="1">正确答案 B</SelectItem>
                    <SelectItem value="2">正确答案 C</SelectItem>
                    <SelectItem value="3">正确答案 D</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-border/60 bg-[var(--surface-low)]/65 px-3 py-2 text-xs">
              <input
                ref={mosaicFileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleUploadMosaicImage(e)}
                className="hidden"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={busy || uploadingMosaic}
                onClick={() => mosaicFileInputRef.current?.click()}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {uploadingMosaic
                  ? '照片上传中...'
                  : mosaicImageUrl
                    ? '更换自定义猜图照片'
                    : '上传自定义猜图照片'}
              </Button>
              {mosaicImageUrl ? (
                <>
                  <img
                    src={mosaicImageUrl}
                    alt="马赛克自定义猜图预览"
                    className="h-9 w-9 rounded-md border border-[var(--border-subtle)] object-cover"
                  />
                  <span className="text-[var(--secondary)]">已启用自定义照片（覆盖内置谜题）</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setMosaicImageUrl('')}
                    className="ml-auto"
                  >
                    改用内置谜题
                  </Button>
                </>
              ) : (
                <span className="text-muted-foreground">
                  未上传时使用内置谜题
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <Button
                type="button"
                variant="secondary"
                disabled={busy}
                onClick={() => void handleStartMosaic()}
              >
                <Play className="h-3.5 w-3.5" />
                开始 15 秒揭秘
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() =>
                  void sendCommand(
                    { action: 'mosaic_reveal_answer' },
                    '已公布高清原图答案与最快猜对榜',
                  )
                }
              >
                <Eye className="h-3.5 w-3.5" />
                公布高清原图答案
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 重置为空闲确认弹窗 */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>确认清空当前互动积分并重置为空闲？</AlertDialogTitle>
            <AlertDialogDescription>
              该操作将重置当前互动游戏局内积分与进度，并将大屏与全场手机切回待机状态。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
            <AlertDialogAction
              disabled={busy}
              onClick={(e) => {
                e.preventDefault()
                setResetDialogOpen(false)
                void sendCommand({ action: 'reset_to_idle' }, '已清空互动积分并重置舞台为空闲状态')
              }}
              variant="destructive"
            >
              确认清空并重置
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
