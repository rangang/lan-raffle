import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BoltIcon, ShieldCheckIcon, SparkIcon, TrophyIcon, UsersIcon } from '../../components/icons'
import { useAppUpdater } from '../../hooks/use-app-updater'
import { useDualScreen } from '../../hooks/use-dual-screen'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { ApiError, requestJson } from '../../services/api-client'
import type { AdminDashboardPayload } from '../../types/domain'
import {
  getGameTypeLabel,
  getJoinModeLabel,
  getWinnerStatusLabel,
} from '../../utils/labels'
import { applyThemeSkin, loadSavedThemeSkin, subscribeThemeSkinSync } from '../../utils/theme-skin'
import { GameDirectorPanel } from './game-director-panel'
import { NetworkHealthBanner } from './network-health-banner'
import { OpsToolsPanel } from './ops-tools-panel'
import { RaffleControlPanel } from './raffle-control-panel'
import { RosterManagerPanel } from './roster-manager-panel'

type ConsoleTab = 'raffle' | 'roster' | 'games' | 'safety' | 'ops'

/**
 * 主屏幕三栏演播厅导播控制台（绛红丝绒视觉 + 本机回环 HttpOnly Cookie 安全鉴权）
 * @returns 导播控制台视图
 */
export default function ConsolePage() {
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null)
  const [activeTab, setActiveTab] = useState<ConsoleTab>('raffle')
  const [needsAuth, setNeedsAuth] = useState<boolean>(false)
  const [devBootstrapToken, setDevBootstrapToken] = useState<string>('')
  const [authError, setAuthError] = useState<string>('')
  const [bannerError, setBannerError] = useState<string>('')
  const requestSeqRef = useRef<number>(0)
  const wsDebounceTimerRef = useRef<number | null>(null)
  const updateCardRef = useRef<HTMLElement | null>(null)
  const { launchStageScreen } = useDualScreen()
  const updater = useAppUpdater()

  const handleJumpToUpdater = useCallback(() => {
    setActiveTab('ops')
    // NOTE: 等待 ops 面板从 display:none 切换为可见后再平滑滚动到软件更新卡片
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

  useEffect(() => {
    const autoBootstrap = async () => {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
      if (isTauri) {
        let lastBootstrapErr = ''
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const { invoke } = await import('@tauri-apps/api/core')
            const token = await invoke<string>('get_bootstrap_token')
            await requestJson('/api/v1/admin/bootstrap-cookie', {
              method: 'POST',
              headers: { 'X-Bootstrap-Token': token },
            })
            lastBootstrapErr = ''
            break
          } catch (err) {
            lastBootstrapErr = err instanceof Error ? err.message : String(err)
            if (attempt === 0) {
              await new Promise((resolve) => window.setTimeout(resolve, 400))
            }
          }
        }
        if (lastBootstrapErr) {
          setAuthError(`桌面端自动握手失败（${lastBootstrapErr}），请确认 8765 端口未被其他旧进程占用后重启软件`)
        }
      }
      await loadDashboard()
    }
    void autoBootstrap()
  }, [loadDashboard])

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
      await loadDashboard()
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '切换网卡失败')
    }
  }

  const handleLaunchStage = async () => {
    setBannerError('')
    try {
      await launchStageScreen()
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '投放副屏大屏失败')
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
      <div className="stage-spotlight" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 20 }}>
        <form
          onSubmit={(e) => void handleManualBootstrap(e)}
          className="velvet-rim-card"
          style={{ width: '100%', maxWidth: 420, padding: 28, borderRadius: 20 }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
            <span style={{ color: 'var(--primary)' }}><SparkIcon size={20} /></span>
            <h2 className="champagne-text" style={{ fontSize: 20, fontWeight: 800 }}>本机导播控制台安全握手</h2>
          </div>
          <p style={{ fontSize: 13, color: 'var(--on-surface-variant)', marginBottom: 16 }}>
            请输入后端启动环境变量 <code className="mono">HOST_ADMIN_TOKEN</code> 换取 HttpOnly 会话：
          </p>
          <input
            type="password"
            autoFocus
            style={{ width: '100%', height: 42, marginBottom: 12 }}
            value={devBootstrapToken}
            onChange={(e) => setDevBootstrapToken(e.target.value)}
            placeholder="HOST_ADMIN_TOKEN"
          />
          {authError && <div style={{ color: 'var(--danger)', fontSize: 13, marginBottom: 10 }}>{authError}</div>}
          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', height: 44, fontSize: 14 }}
          >
            验证本机导播权限
          </button>
        </form>
      </div>
    )
  }

  if (!dashboard) {
    return (
      <div className="stage-spotlight" style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24 }}>
        <div style={{ textAlign: 'center' }}>
          {bannerError ? (
            <>
              <div style={{ color: 'var(--danger)', marginBottom: 12 }}>{bannerError}</div>
              <button type="button" onClick={() => void loadDashboard()} className="btn btn-primary">
                重新连接控制台
              </button>
            </>
          ) : (
            <span style={{ color: 'var(--on-surface-variant)' }}>正在加载演播导播控制台...</span>
          )}
        </div>
      </div>
    )
  }

  return (
    <div style={{ minHeight: '100vh', background: 'var(--surface)' }}>
      <NetworkHealthBanner
        network={dashboard.network}
        onlineCount={dashboard.online_count}
        onSelectIp={handleSelectPreferredIp}
        onLaunchStage={handleLaunchStage}
      />

      {bannerError && (
        <div
          style={{
            padding: '10px 20px',
            background: 'rgba(244, 63, 94, 0.14)',
            borderBottom: '1px solid rgba(244, 63, 94, 0.4)',
            color: '#fda4af',
            fontSize: 13,
          }}
        >
          {bannerError}
        </div>
      )}

      <div className="console-layout-grid">
        {/* 左栏：模块导航 */}
        <aside
          style={{
            padding: '16px 12px',
            borderRight: '1px solid var(--outline-variant)',
            background: 'var(--surface-low)',
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
          }}
        >
          <nav style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', padding: '4px 10px 8px' }}>
              演播控场模块
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('raffle')}
              className={`btn ${activeTab === 'raffle' ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <TrophyIcon size={15} /> 奖项与开奖
              </span>
              <span className="mono" style={{ fontSize: 11 }}>{dashboard.prizes.length}</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('roster')}
              className={`btn ${activeTab === 'roster' ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <UsersIcon size={15} /> 双池名单与审核
              </span>
              {stats.pending > 0 && (
                <span
                  className="mono"
                  style={{
                    fontSize: 11,
                    padding: '1px 7px',
                    borderRadius: 999,
                    background: 'rgba(245, 208, 169, 0.18)',
                    color: 'var(--secondary)',
                  }}
                >
                  {stats.pending}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('games')}
              className={`btn ${activeTab === 'games' ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <BoltIcon size={15} /> 互动游戏切场
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('safety')}
              className={`btn ${activeTab === 'safety' ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheckIcon size={15} /> 核销与断电快照
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ops')}
              className={`btn ${activeTab === 'ops' ? 'btn-secondary' : 'btn-ghost'}`}
              style={{ justifyContent: 'space-between', width: '100%' }}
            >
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <SparkIcon size={15} /> 主题·压测与复盘
              </span>
              {updater.updateInfo?.available && (
                <span
                  title={`发现新版本 v${updater.updateInfo.version || ''}`}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    background: '#f43f5e',
                    boxShadow: '0 0 0 3px rgba(244, 63, 94, 0.28)',
                    flexShrink: 0,
                  }}
                />
              )}
            </button>
          </nav>

          <div
            style={{
              padding: '12px 10px',
              borderTop: '1px solid var(--outline-variant)',
              fontSize: 12,
              color: 'var(--on-surface-variant)',
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
            }}
          >
            <div style={{ color: 'var(--on-surface)', fontWeight: 600 }}>{dashboard.session.title}</div>
            <div>入池模式：{getJoinModeLabel(dashboard.session.join_mode)}</div>
            <div>入场 PIN：<span className="mono">{dashboard.session.entry_pin_preview || '未设'}</span></div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                paddingTop: 6,
                borderTop: '1px dashed var(--outline-variant)',
              }}
            >
              <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                v{updater.currentVersion}
              </span>
              <span style={{ fontSize: 10, color: 'var(--on-surface-variant)' }}>
                {updater.isDesktopApp ? '桌面版' : '预览版'}
              </span>
            </div>
            {updater.updateInfo?.available && (
              <button
                type="button"
                onClick={handleJumpToUpdater}
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                  padding: '6px 8px',
                  borderRadius: 8,
                  border: '1px solid rgba(244, 63, 94, 0.5)',
                  background: 'rgba(244, 63, 94, 0.16)',
                  color: '#fda4af',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 999,
                    background: '#fb7185',
                    flexShrink: 0,
                  }}
                />
                <span className="mono">
                  发现新版本 v{updater.updateInfo.version || '新版本'}
                </span>
              </button>
            )}
          </div>
        </aside>

        {/* 中栏：KPI 指标条 + 当前主控面板 */}
        <main style={{ padding: 20 }}>
          <div
            className="tnum"
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              gap: 12,
              marginBottom: 20,
            }}
          >
            <div className="velvet-surface" style={{ padding: '14px 16px', borderRadius: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 4 }}>已入池资格</div>
              <div className="mono champagne-text" style={{ fontSize: 24, fontWeight: 800 }}>{stats.approved}</div>
            </div>
            <div className="velvet-surface" style={{ padding: '14px 16px', borderRadius: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 4 }}>实时 WS 在线</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: 'var(--success)' }}>
                {dashboard.online_count}
              </div>
            </div>
            <div className="velvet-surface" style={{ padding: '14px 16px', borderRadius: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 4 }}>待人工审核</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800, color: 'var(--secondary)' }}>
                {stats.pending}
              </div>
            </div>
            <div className="velvet-surface" style={{ padding: '14px 16px', borderRadius: 12 }}>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginBottom: 4 }}>中奖 / 已核销</div>
              <div className="mono" style={{ fontSize: 24, fontWeight: 800 }}>
                {dashboard.winners.length} / {stats.redeemed}
              </div>
            </div>
          </div>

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
          <div style={{ display: activeTab === 'ops' ? 'block' : 'none' }}>
            <OpsToolsPanel
              customConfig={dashboard.session.custom_config}
              isActive={activeTab === 'ops'}
              updater={updater}
              updateSectionRef={updateCardRef}
              onRefresh={loadDashboard}
            />
          </div>
        </main>

        {/* 右栏：ON AIR 副屏状态监看 + 最新中奖动态 */}
        <aside
          style={{
            padding: 16,
            borderLeft: '1px solid var(--outline-variant)',
            background: 'rgba(20, 7, 11, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--on-surface-variant)' }}>
            <span>PGM 副屏状态监看</span>
            <span className="mono" style={{ color: 'var(--success)' }}>60 FPS</span>
          </div>

          <div
            className="velvet-rim-card"
            style={{
              aspectRatio: '16 / 9',
              borderRadius: 14,
              padding: 14,
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
            }}
          >
            <span
              className="mono"
              style={{
                position: 'absolute',
                top: 10,
                left: 10,
                fontSize: 10,
                padding: '2px 8px',
                borderRadius: 4,
                background: 'rgba(244, 63, 94, 0.2)',
                border: '1px solid rgba(244, 63, 94, 0.45)',
                color: '#fda4af',
              }}
            >
              ON AIR
            </span>
            <div className="champagne-text" style={{ fontSize: 15, fontWeight: 700 }}>
              {dashboard.game.active_game === 'idle'
                ? '3D 绛红丝绒星河舞台'
                : `互动中：${getGameTypeLabel(dashboard.game.active_game)}`}
            </div>
            <div className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 4 }}>
              扫码地址：{dashboard.network.selected_ip}
            </div>
          </div>

          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--primary)' }}>
            最新中奖记录（实时同步）
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, overflowY: 'auto' }}>
            {dashboard.winners.slice(0, 6).map((win) => (
              <div
                key={win.win_record_id}
                className="velvet-surface"
                style={{ padding: 10, borderRadius: 10, fontSize: 12 }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                  <strong>{win.display_name}</strong>
                  <span className="mono" style={{ color: 'var(--secondary)' }}>{win.redemption_code}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--on-surface-variant)' }}>
                  <span>{win.prize_name}</span>
                  <span>{getWinnerStatusLabel(win.status)}</span>
                </div>
              </div>
            ))}
          </div>
        </aside>
      </div>
    </div>
  )
}
