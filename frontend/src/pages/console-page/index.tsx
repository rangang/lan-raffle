import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Award,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  KeyRound,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  Wifi,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Badge,
  Button,
  Card,
  Input,
  Separator,
  Toaster,
  TooltipProvider,
} from '@/components/ui'
import { useAppUpdater } from '@/hooks/use-app-updater'
import { useDualScreen } from '@/hooks/use-dual-screen'
import { useLanWebSocket } from '@/hooks/use-lan-web-socket'
import { cn } from '@/lib/utils'
import { ApiError, requestJson } from '@/services/api-client'
import type { AdminDashboardPayload, StageControlState, StageVisualMode } from '@/types/domain'
import { DEFAULT_COUNTDOWN_STATE } from '@/utils/countdown'
import { getGameTypeLabel, getJoinModeLabel, getWinnerStatusLabel } from '@/utils/labels'
import { applyThemeSkin, loadSavedThemeSkin, subscribeThemeSkinSync } from '@/utils/theme-skin'
import { GameDirectorPanel } from './game-director-panel'
import { NetworkHealthBanner } from './network-health-banner'
import { OpsToolsPanel, type OpsSubTab } from './ops-tools-panel'
import { RaffleControlPanel } from './raffle-control-panel'
import { RosterManagerPanel } from './roster-manager-panel'
import { StageControlPanel } from './stage-control-panel'

const DEFAULT_STAGE_CONTROL: StageControlState = {
  visual_mode: 'auto',
  show_qr: true,
  show_prize_badge: true,
  show_participant_count: true,
  show_draw_button: true,
  bgm_playing: false,
  master_muted: true,
  bgm_volume: 0.35,
  fanfare_volume: 0.85,
  sfx_volume: 0.75,
  countdown: DEFAULT_COUNTDOWN_STATE,
}

const VISUAL_MODE_LABELS: Record<StageVisualMode, string> = {
  auto: '跟随奖项舞台',
  sphere_3d: '3D 星河舞台',
  helix_3d: '3D 双螺旋舞台',
  grid_3d: '3D 量子矩阵',
  slot_machine: '霓虹老虎机',
  marquee_grid: '炫光跑马灯',
  lucky_wheel: '幸运大转盘',
  countdown: '时刻倒计时',
}

type ConsoleTab = 'raffle' | 'roster' | 'games' | 'safety' | 'ops'

const BOOTSTRAP_MAX_WAIT_MS = 15_000
const BOOTSTRAP_RETRY_INTERVAL_MS = 400

/**
 * 判断启动握手阶段的异常是否属于本地后端仍在启动中的瞬态错误（如 Vite 代理 500 / 连接拒绝）
 * @param err 捕获的异常对象
 * @returns 是否应继续等待并重试
 */
function isTransientStartupError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status >= 500
  }
  return true
}

/**
 * 主屏幕三栏演播厅导播控制台（Tailwind CSS v4 + shadcn/ui + 三套盛典皮肤 + HttpOnly Cookie 鉴权）
 * @returns 导播控制台视图
 */
export default function ConsolePage() {
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null)
  const [activeTab, setActiveTab] = useState<ConsoleTab>('raffle')
  const [opsSubTab, setOpsSubTab] = useState<OpsSubTab>('brand')
  const [rightRailOpen, setRightRailOpen] = useState<boolean>(true)
  const [winnersExpanded, setWinnersExpanded] = useState<boolean>(true)
  const [needsAuth, setNeedsAuth] = useState<boolean>(false)
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true)
  const [devBootstrapToken, setDevBootstrapToken] = useState<string>('')
  const [authError, setAuthError] = useState<string>('')
  const [bannerError, setBannerError] = useState<string>('')
  const requestSeqRef = useRef<number>(0)
  const bootstrapSeqRef = useRef<number>(0)
  const wsDebounceTimerRef = useRef<number | null>(null)
  const updateCardRef = useRef<HTMLElement | null>(null)
  const { launchStageScreen } = useDualScreen()
  const updater = useAppUpdater()
  const isTauriDesktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window

  const handleJumpToUpdater = useCallback(() => {
    setActiveTab('ops')
    setOpsSubTab('system')
    // NOTE: 等待 ops 面板及 system 子页签切换为可见后再平滑滚动到软件更新卡片
    window.setTimeout(() => {
      updateCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 60)
  }, [])

  useEffect(() => {
    applyThemeSkin(loadSavedThemeSkin())
    return subscribeThemeSkinSync()
  }, [])

  const loadDashboard = useCallback(async () => {
    const seq = ++requestSeqRef.current
    try {
      const data = await requestJson<AdminDashboardPayload>('/api/v1/admin/dashboard')
      if (seq !== requestSeqRef.current) return
      setDashboard(data)
      setNeedsAuth(false)
      setBannerError('')
    } catch (err) {
      if (seq !== requestSeqRef.current) return
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setNeedsAuth(true)
        return
      }
      setBannerError(err instanceof Error ? err.message : '拉取控制台看板失败，请稍后重试')
    }
  }, [])

  const bootstrapAndLoad = useCallback(async () => {
    const seq = ++bootstrapSeqRef.current
    setIsBootstrapping(true)
    setBannerError('')
    setAuthError('')

    if (isTauriDesktop) {
      // NOTE: 本地开发模式（Vite 代理 5173 -> 8765）下前端窗口早于 Python 边车就绪，
      // 后端尚未监听时代理会返回 500 Internal Server Error，需在冷启动窗口内持续轮询等待就绪
      const deadline = Date.now() + BOOTSTRAP_MAX_WAIT_MS
      let bootstrapSucceeded = false
      let lastErr: unknown = null
      let authRejectCount = 0

      while (seq === bootstrapSeqRef.current) {
        try {
          const { invoke } = await import('@tauri-apps/api/core')
          const token = await invoke<string>('get_bootstrap_token')
          if (seq !== bootstrapSeqRef.current) return
          await requestJson('/api/v1/admin/bootstrap-cookie', {
            method: 'POST',
            headers: { 'X-Bootstrap-Token': token },
          })
          bootstrapSucceeded = true
          break
        } catch (err) {
          if (seq !== bootstrapSeqRef.current) return
          lastErr = err
          const isAuthReject = err instanceof ApiError && (err.status === 401 || err.status === 403)
          if (isAuthReject) {
            authRejectCount += 1
            // 401/403 说明 8765 端口已有服务响应但密钥不匹配，仅做一次短暂重试避免误判
            if (authRejectCount >= 2 || Date.now() >= deadline) {
              break
            }
          } else if (!isTransientStartupError(err) || Date.now() >= deadline) {
            break
          }
          await new Promise((resolve) => window.setTimeout(resolve, BOOTSTRAP_RETRY_INTERVAL_MS))
        }
      }

      if (seq !== bootstrapSeqRef.current) return

      if (!bootstrapSucceeded) {
        const lastErrMsg = lastErr instanceof Error ? lastErr.message : String(lastErr ?? '未知错误')
        const isAuthReject =
          lastErr instanceof ApiError && (lastErr.status === 401 || lastErr.status === 403)
        if (isAuthReject) {
          setAuthError(
            `桌面端自动握手失败（${lastErrMsg}），请确认 8765 端口未被其他旧进程占用后重启软件`,
          )
          setNeedsAuth(true)
        } else {
          setBannerError(
            `本地导播后端服务未就绪（${lastErrMsg}），请稍候或点击下方按钮重新连接`,
          )
        }
        setIsBootstrapping(false)
        return
      }
    }

    await loadDashboard()
    if (seq === bootstrapSeqRef.current) {
      setIsBootstrapping(false)
    }
  }, [isTauriDesktop, loadDashboard])

  useEffect(() => {
    void bootstrapAndLoad()
    return () => {
      // NOTE: 组件卸载或 StrictMode 双挂载清理时推进序号，丢弃过期异步握手流程
      bootstrapSeqRef.current += 1
    }
  }, [bootstrapAndLoad])

  const scheduleDashboardRefresh = useCallback(() => {
    // NOTE: 对 /ws/admin 高频事件实施 350ms 防抖节流，避免百人并发签到时引发看板请求风暴
    if (wsDebounceTimerRef.current !== null) {
      window.clearTimeout(wsDebounceTimerRef.current)
    }
    wsDebounceTimerRef.current = window.setTimeout(() => {
      wsDebounceTimerRef.current = null
      void loadDashboard()
    }, 350)
  }, [loadDashboard])

  useEffect(() => {
    return () => {
      if (wsDebounceTimerRef.current !== null) {
        window.clearTimeout(wsDebounceTimerRef.current)
        wsDebounceTimerRef.current = null
      }
    }
  }, [])

  useLanWebSocket({
    channelPath: '/ws/admin',
    enabled: Boolean(dashboard && !needsAuth),
    onMessage: scheduleDashboardRefresh,
  })

  const handleManualBootstrap = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault()
    setAuthError('')
    try {
      await requestJson('/api/v1/admin/bootstrap-cookie', {
        method: 'POST',
        headers: { 'X-Bootstrap-Token': devBootstrapToken.trim() },
      })
      setDevBootstrapToken('')
      toast.success('本机导播权限验证成功')
      await loadDashboard()
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : '本机令牌校验失败')
    }
  }

  const handleSelectPreferredIp = async (ip: string) => {
    if (!dashboard) return
    setBannerError('')
    try {
      await requestJson('/api/v1/admin/session', {
        method: 'PUT',
        body: JSON.stringify({
          title: dashboard.session.title,
          scene_preset: dashboard.session.scene_preset,
          join_mode: dashboard.session.join_mode,
          entry_pin: dashboard.session.entry_pin_preview || null,
          expected_capacity: dashboard.session.expected_capacity,
          allow_join: dashboard.session.allow_join,
          preferred_ip: ip,
        }),
      })
      toast.success(`已切换广播网卡至 ${ip}`)
      await loadDashboard()
    } catch (err) {
      const message = err instanceof Error ? err.message : '切换网卡失败'
      setBannerError(message)
      toast.error(message)
    }
  }

  const handleLaunchStage = async () => {
    setBannerError('')
    try {
      await launchStageScreen()
      toast.success('已向扩展屏投放舞台窗口')
    } catch (err) {
      const message = err instanceof Error ? err.message : '投放副屏大屏失败'
      setBannerError(message)
      toast.error(message)
    }
  }

  const stats = useMemo(() => {
    if (!dashboard) return { approved: 0, pending: 0, redeemed: 0 }
    return {
      approved: dashboard.roster.filter((p) => p.review_status === 'approved').length,
      pending: dashboard.roster.filter((p) => p.review_status === 'pending').length,
      redeemed: dashboard.winners.filter((w) => w.status === 'redeemed').length,
    }
  }, [dashboard])

  if (needsAuth) {
    return (
      <div className="stage-spotlight grid min-h-screen place-items-center p-5">
        <Toaster />
        <form
          onSubmit={(e) => void handleManualBootstrap(e)}
          className="velvet-rim-card w-full max-w-[420px] rounded-[20px] p-7"
        >
          <div className="mb-2.5 flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-primary" />
            <h2 className="champagne-text text-xl font-extrabold">本机导播控制台安全握手</h2>
          </div>
          <p className="mb-4 text-[13px] text-muted-foreground">
            请输入本机管理令牌：
          </p>
          <Input
            type="password"
            autoFocus
            className="mb-3 h-11"
            value={devBootstrapToken}
            onChange={(e) => setDevBootstrapToken(e.target.value)}
            placeholder="请输入管理令牌"
          />
          {authError && <div className="mb-3 text-[13px] text-destructive">{authError}</div>}
          <Button type="submit" size="lg" className="w-full">
            验证本机导播权限
          </Button>
          {isTauriDesktop && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="mt-2.5 w-full"
              disabled={isBootstrapping}
              onClick={() => void bootstrapAndLoad()}
            >
              {isBootstrapping ? '正在重新握手...' : '重试桌面端自动握手'}
            </Button>
          )}
        </form>
      </div>
    )
  }

  if (!dashboard) {
    return (
      <div className="stage-spotlight grid min-h-screen place-items-center p-6">
        <Toaster />
        <div className="flex flex-col items-center gap-3 text-center">
          {bannerError && !isBootstrapping ? (
            <>
              <div className="text-sm text-destructive">{bannerError}</div>
              <Button type="button" onClick={() => void bootstrapAndLoad()}>
                重新连接控制台
              </Button>
            </>
          ) : (
            <span className="text-sm text-muted-foreground">
              {isBootstrapping ? '正在启动并连接本地导播服务...' : '正在加载演播导播控制台...'}
            </span>
          )}
        </div>
      </div>
    )
  }

  const navItems: Array<{
    key: ConsoleTab
    label: string
    icon: typeof Trophy
    badge?: React.ReactNode
  }> = [
    {
      key: 'raffle',
      label: '奖项与开奖',
      icon: Trophy,
      badge: <span className="mono text-[11px] opacity-80">{dashboard.prizes.length}</span>,
    },
    {
      key: 'roster',
      label: '双池名单与审核',
      icon: Users,
      badge:
        stats.pending > 0 ? (
          <Badge variant="warning" className="mono px-1.5 py-0 text-[10px]">
            {stats.pending}
          </Badge>
        ) : undefined,
    },
    {
      key: 'games',
      label: '互动游戏切场',
      icon: Zap,
    },
    {
      key: 'safety',
      label: '核销与断电快照',
      icon: ShieldCheck,
    },
    {
      key: 'ops',
      label: '主题·压测与复盘',
      icon: Sparkles,
      badge: updater.updateInfo?.available ? (
        <span
          title={`发现新版本 v${updater.updateInfo.version || ''}`}
          className="h-2 w-2 shrink-0 rounded-full bg-rose-500 shadow-[0_0_0_3px_rgba(244,63,94,0.28)]"
        />
      ) : undefined,
    },
  ]

  return (
    <TooltipProvider delayDuration={200}>
      <Toaster />
      <div className="console-shell bg-background text-foreground">
        <NetworkHealthBanner
          network={dashboard.network}
          onlineCount={dashboard.online_count}
          rightRailOpen={rightRailOpen}
          onToggleRightRail={() => setRightRailOpen((prev) => !prev)}
          onSelectIp={handleSelectPreferredIp}
          onLaunchStage={handleLaunchStage}
        />

        {bannerError && (
          <div className="shrink-0 border-b border-rose-500/40 bg-rose-500/14 px-5 py-2.5 text-[13px] text-rose-300">
            {bannerError}
          </div>
        )}

        <div
          className={cn(
            'console-layout-grid',
            !rightRailOpen && 'console-layout-grid--collapsed',
          )}
        >
          {/* 左栏：模块导航（独立滚动） */}
          <aside className="console-pane flex flex-col justify-between border-r border-border bg-[var(--surface-low)] px-3 py-4">
            <nav className="flex shrink-0 flex-col gap-1">
              <div className="px-2.5 pb-2 pt-1 text-[11px] font-medium tracking-wider text-muted-foreground">
                演播控场模块
              </div>
              {navItems.map((item) => {
                const Icon = item.icon
                const active = activeTab === item.key
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveTab(item.key)}
                    className={cn(
                      'flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-[13px] font-semibold transition-all',
                      active
                        ? 'border-[var(--border-subtle)] bg-[var(--surface-high)] text-primary shadow-sm'
                        : 'border-transparent bg-transparent text-muted-foreground hover:bg-[var(--outline-subtle)] hover:text-foreground',
                    )}
                  >
                    <span className="inline-flex items-center gap-2">
                      <Icon className="h-4 w-4 shrink-0" />
                      {item.label}
                    </span>
                    {item.badge}
                  </button>
                )
              })}
            </nav>

            <div className="mt-4 flex shrink-0 flex-col gap-1.5 border-t border-border px-2.5 pt-3 text-xs text-muted-foreground">
              <div className="truncate font-semibold text-foreground">{dashboard.session.title}</div>
              <div>入池模式：{getJoinModeLabel(dashboard.session.join_mode)}</div>
              <div>
                入场口令：
                <span className="mono text-foreground">
                  {dashboard.session.entry_pin_preview || '未设'}
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between gap-1.5 border-t border-dashed border-border pt-2">
                <span className="mono text-[11px]">v{updater.currentVersion}</span>
                <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                  {updater.isDesktopApp ? '桌面版' : '预览版'}
                </Badge>
              </div>
              {updater.updateInfo?.available && (
                <button
                  type="button"
                  onClick={handleJumpToUpdater}
                  className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-rose-500/50 bg-rose-500/15 px-2 py-1.5 text-[11px] font-bold text-rose-300 transition-colors hover:bg-rose-500/25"
                >
                  <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-400" />
                  <span className="mono">发现新版本 v{updater.updateInfo.version || '新版本'}</span>
                </button>
              )}
            </div>
          </aside>

          {/* 中栏：紧凑 KPI 指标条（仅在核心抽奖/名单页显示）+ 当前主控面板（独立滚动） */}
          <main className="console-pane min-w-0 p-5">
            {(activeTab === 'raffle' || activeTab === 'roster') && (
              <div className="tnum mb-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
                <Card variant="glass" className="flex items-center justify-between rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] text-muted-foreground">已入池资格</div>
                    <div className="mono champagne-text text-xl font-extrabold">{stats.approved}</div>
                  </div>
                  <Users className="h-4 w-4 text-primary/65" />
                </Card>
                <Card variant="glass" className="flex items-center justify-between rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] text-muted-foreground">实时在线</div>
                    <div className="mono text-xl font-extrabold text-[var(--success)]">
                      {dashboard.online_count}
                    </div>
                  </div>
                  <Wifi className="h-4 w-4 text-[var(--success)]/75" />
                </Card>
                <Card variant="glass" className="flex items-center justify-between rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] text-muted-foreground">待人工审核</div>
                    <div className="mono text-xl font-extrabold text-[var(--secondary)]">
                      {stats.pending}
                    </div>
                  </div>
                  <Clock className="h-4 w-4 text-[var(--secondary)]/75" />
                </Card>
                <Card variant="glass" className="flex items-center justify-between rounded-xl px-3.5 py-2.5">
                  <div>
                    <div className="text-[11px] text-muted-foreground">中奖 / 已核销</div>
                    <div className="mono text-xl font-extrabold">
                      {dashboard.winners.length} / {stats.redeemed}
                    </div>
                  </div>
                  <CheckCircle2 className="h-4 w-4 text-primary/65" />
                </Card>
              </div>
            )}

            {activeTab === 'raffle' && (
              <RaffleControlPanel
                prizes={dashboard.prizes}
                winners={dashboard.winners}
                survivorIds={dashboard.game.survivor_ids}
                snapshots={dashboard.snapshots}
                mode="raffle"
                onRefresh={loadDashboard}
              />
            )}
            {activeTab === 'roster' && (
              <RosterManagerPanel
                session={dashboard.session}
                roster={dashboard.roster}
                onRefresh={loadDashboard}
              />
            )}
            {activeTab === 'games' && (
              <GameDirectorPanel game={dashboard.game} onRefresh={loadDashboard} />
            )}
            {activeTab === 'safety' && (
              <RaffleControlPanel
                prizes={dashboard.prizes}
                winners={dashboard.winners}
                survivorIds={dashboard.game.survivor_ids}
                snapshots={dashboard.snapshots}
                mode="safety"
                onRefresh={loadDashboard}
              />
            )}
            {/* NOTE: 保持 OpsToolsPanel 挂载，避免切换 Tab 时丢失未保存的自定义草稿或中断正在试听的自定义音乐 */}
            <div className={activeTab === 'ops' ? 'block' : 'hidden'}>
              <OpsToolsPanel
                customConfig={dashboard.session.custom_config}
                isActive={activeTab === 'ops'}
                activeSubTab={opsSubTab}
                onSubTabChange={setOpsSubTab}
                updater={updater}
                updateSectionRef={updateCardRef}
                onRefresh={loadDashboard}
              />
            </div>
          </main>

          {/* 右栏：紧凑 ON AIR 实时状态条 + 大屏遥控 + 抽奖页专属中奖动态（支持一键收起，独立滚动） */}
          {rightRailOpen && (
            <aside className="console-pane border-l border-border bg-[var(--surface-low)]/60 p-3.5">
              <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 rounded-xl border border-border/80 bg-[var(--surface-high)]/65 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge
                    variant="destructive"
                    className="shrink-0 rounded px-1.5 py-0 text-[10px]"
                  >
                    大屏中
                  </Badge>
                  <span className="truncate text-xs font-bold text-foreground">
                    {dashboard.game.active_game === 'idle'
                      ? VISUAL_MODE_LABELS[
                          (dashboard.stage_control ?? DEFAULT_STAGE_CONTROL).visual_mode
                        ]
                      : `互动：${getGameTypeLabel(dashboard.game.active_game)}`}
                  </span>
                </div>
                <span
                  className="mono shrink-0 text-[10px] text-muted-foreground"
                  title={`扫码接入地址：${dashboard.network.join_url}`}
                >
                  {dashboard.network.selected_ip}
                </span>
              </div>

              <StageControlPanel
                stageControl={dashboard.stage_control ?? DEFAULT_STAGE_CONTROL}
                allowJoin={dashboard.session.allow_join}
                onControlUpdated={(nextControl) =>
                  setDashboard((prev) => (prev ? { ...prev, stage_control: nextControl } : prev))
                }
                onError={setBannerError}
              />

              {activeTab === 'raffle' && (
                <>
                  <Separator />

                  <button
                    type="button"
                    onClick={() => setWinnersExpanded((prev) => !prev)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-md px-1 py-0.5 text-left transition-colors hover:bg-[var(--outline-subtle)]"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                      <Award className="h-3.5 w-3.5" />
                      <span>最新中奖记录</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-muted-foreground">
                      <span className="mono text-[11px]">{dashboard.winners.length} 条</span>
                      {winnersExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </div>
                  </button>

                  {winnersExpanded && (
                    <div className="flex max-h-[240px] flex-col gap-2 overflow-y-auto pr-0.5">
                      {dashboard.winners.length === 0 ? (
                        <div className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">
                          暂无中奖记录
                        </div>
                      ) : (
                        dashboard.winners.slice(0, 6).map((win) => (
                          <Card
                            key={win.win_record_id}
                            variant="glass"
                            className="rounded-xl p-2.5 text-xs"
                          >
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <strong className="truncate text-foreground">
                                {win.display_name}
                              </strong>
                              <span className="mono shrink-0 text-[11px] text-[var(--secondary)]">
                                {win.redemption_code}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                              <span className="truncate">{win.prize_name}</span>
                              <Badge
                                variant={win.status === 'redeemed' ? 'success' : 'secondary'}
                                className="px-1.5 py-0 text-[10px]"
                              >
                                {getWinnerStatusLabel(win.status)}
                              </Badge>
                            </div>
                          </Card>
                        ))
                      )}
                    </div>
                  )}
                </>
              )}
              </div>
            </aside>
          )}
        </div>
      </div>
    </TooltipProvider>
  )
}
