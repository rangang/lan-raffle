import { useCallback, useEffect, useRef, useState } from 'react'
import { useDualScreen } from '../../hooks/use-dual-screen'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { ApiError, requestJson } from '../../services/api-client'
import type { AdminDashboardPayload } from '../../types/domain'
import { GameDirectorPanel } from './game-director-panel'
import { NetworkHealthBanner } from './network-health-banner'
import { RaffleControlPanel } from './raffle-control-panel'
import { RosterManagerPanel } from './roster-manager-panel'

/**
 * 主屏幕导播控制台顶层页面（通过本机回环 + HttpOnly Cookie 安全鉴权）
 * @returns 导播控制台视图
 */
export default function ConsolePage() {
  const [dashboard, setDashboard] = useState<AdminDashboardPayload | null>(null)
  const [needsAuth, setNeedsAuth] = useState<boolean>(false)
  const [devBootstrapToken, setDevBootstrapToken] = useState<string>('')
  const [authError, setAuthError] = useState<string>('')
  const [bannerError, setBannerError] = useState<string>('')
  const requestSeqRef = useRef<number>(0)
  const { launchStageScreen } = useDualScreen()

  const loadDashboard = useCallback(async () => {
    // NOTE: 通过递增请求序号丢弃并发乱序到达的旧响应，避免旧数据覆盖最新看板状态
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
      setBannerError(err instanceof Error ? err.message : '加载导播看板失败，请检查后端连接')
    }
  }, [])

  useEffect(() => {
    const autoBootstrap = async () => {
      const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
      if (isTauri) {
        try {
          const { invoke } = await import('@tauri-apps/api/core')
          const token = await invoke<string>('get_bootstrap_token')
          await requestJson('/api/v1/admin/bootstrap-cookie', {
            method: 'POST',
            headers: { 'X-Bootstrap-Token': token },
          })
        } catch {
          // NOTE: 若握手异常则交由下方 loadDashboard 进入手动输入兜底
        }
      }
      await loadDashboard()
    }
    void autoBootstrap()
  }, [loadDashboard])

  useLanWebSocket({
    channelPath: '/ws/admin',
    enabled: Boolean(dashboard && !needsAuth),
    onMessage: () => {
      void loadDashboard()
    },
  })

  const handleManualBootstrap = async () => {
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
      setBannerError(err instanceof Error ? err.message : '切换局域网网卡失败')
    }
  }

  const handleLaunchStage = async () => {
    setBannerError('')
    try {
      await launchStageScreen()
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : '投放扩展屏大屏失败')
    }
  }

  if (needsAuth) {
    return (
      <div
        style={{
          maxWidth: 420,
          margin: '80px auto',
          background: 'var(--bg-panel)',
          padding: 24,
          borderRadius: 14,
        }}
      >
        <h2 style={{ marginBottom: 10 }}>本机导播控制台安全握手</h2>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
          当前处于浏览器开发模式，请输入后端启动环境变量 HOST_ADMIN_TOKEN 换取 HttpOnly 会话：
        </p>
        <input
          type="password"
          style={{ width: '100%', marginBottom: 12 }}
          value={devBootstrapToken}
          onChange={(e) => setDevBootstrapToken(e.target.value)}
          placeholder="HOST_ADMIN_TOKEN"
        />
        {authError && (
          <div style={{ color: 'var(--accent-red)', fontSize: 13, marginBottom: 10 }}>
            {authError}
          </div>
        )}
        <button
          type="button"
          onClick={() => void handleManualBootstrap()}
          style={{
            width: '100%',
            padding: '12px 0',
            background: 'var(--accent-gold)',
            color: '#111827',
          }}
        >
          验证本机导播权限
        </button>
      </div>
    )
  }

  if (!dashboard) {
    return (
      <div style={{ padding: 32 }}>
        <div>正在加载导播控制台...</div>
        {bannerError && (
          <div style={{ color: 'var(--accent-red)', fontSize: 13, marginTop: 10 }}>
            {bannerError}
            <button
              type="button"
              onClick={() => void loadDashboard()}
              style={{
                marginLeft: 12,
                padding: '4px 10px',
                background: 'var(--bg-card)',
                color: '#fff',
              }}
            >
              重试
            </button>
          </div>
        )}
      </div>
    )
  }

  return (
    <div style={{ maxWidth: 1360, margin: '0 auto', padding: 18 }}>
      <NetworkHealthBanner
        network={dashboard.network}
        onlineCount={dashboard.online_count}
        onSelectIp={handleSelectPreferredIp}
        onLaunchStage={handleLaunchStage}
      />

      {bannerError && (
        <div style={{ color: 'var(--accent-red)', fontSize: 13, marginBottom: 12 }}>
          {bannerError}
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <RosterManagerPanel
          session={dashboard.session}
          roster={dashboard.roster}
          onRefresh={loadDashboard}
        />
        <RaffleControlPanel
          prizes={dashboard.prizes}
          winners={dashboard.winners}
          survivorIds={dashboard.game.survivor_ids}
          snapshots={dashboard.snapshots}
          onRefresh={loadDashboard}
        />
      </div>

      <GameDirectorPanel game={dashboard.game} onRefresh={loadDashboard} />
    </div>
  )
}
