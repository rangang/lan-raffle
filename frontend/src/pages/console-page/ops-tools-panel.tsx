import { useEffect, useState } from 'react'
import { useStageAudio } from '../../hooks/use-stage-audio'
import { requestJson } from '../../services/api-client'
import type { BenchmarkReport } from '../../types/domain'
import {
  applyThemeSkin,
  loadSavedThemeSkin,
  subscribeThemeSkinSync,
  type ThemeSkin,
} from '../../utils/theme-skin'

interface ThemeSkinOption {
  id: ThemeSkin
  name: string
  subtitle: string
  swatches: [string, string, string]
}

const THEME_OPTIONS: ThemeSkinOption[] = [
  {
    id: 'crimson',
    name: '绛红丝绒 · 摩登晚宴',
    subtitle: '变体 B（默认）· 玫瑰香槟金与深红丝绒聚光灯',
    swatches: ['#14070B', '#F3C6B6', '#F5D0A9'],
  },
  {
    id: 'aurora',
    name: '暗夜极光 · 赛博盛典',
    subtitle: '变体 A · 深空玄黑、极光冰青与电光紫氛围',
    swatches: ['#060913', '#67E8F9', '#A78BFA'],
  },
  {
    id: 'liquid',
    name: '液态钛银 · 空间玻璃',
    subtitle: '变体 C · 深石墨底、液态银白与冰蓝折射光晕',
    swatches: ['#0E1117', '#E2E8F0', '#7DD3FC'],
  },
]

const VIRTUAL_USER_OPTIONS = [200, 500, 1000] as const

/**
 * 导播台「主题·压测与复盘」运维工具面板（三套皮肤一键同步、纯离线分轨音效控台、千人协程压测器、全景 Excel 复盘导出）
 * @returns 主题压测与复盘面板
 */
export function OpsToolsPanel() {
  const [currentSkin, setCurrentSkin] = useState<ThemeSkin>(() => loadSavedThemeSkin())
  const [virtualUsers, setVirtualUsers] = useState<number>(1000)
  const [benchmarkLoading, setBenchmarkLoading] = useState<boolean>(false)
  const [benchmarkError, setBenchmarkError] = useState<string>('')
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReport | null>(null)
  const [exportLoading, setExportLoading] = useState<boolean>(false)
  const [exportMessage, setExportMessage] = useState<string>('')

  const {
    masterMuted,
    bgmVolume,
    fanfareVolume,
    sfxVolume,
    ambientRunning,
    toggleMasterMuted,
    setBgmVolume,
    setFanfareVolume,
    setSfxVolume,
    playFanfare,
    playCueSfx,
    toggleAmbientPulse,
  } = useStageAudio(false)

  useEffect(() => {
    return subscribeThemeSkinSync((skin) => {
      setCurrentSkin(skin)
    })
  }, [])

  const handleSelectSkin = (skin: ThemeSkin) => {
    setCurrentSkin(skin)
    applyThemeSkin(skin)
  }

  const handleRunBenchmark = async () => {
    if (benchmarkLoading) return
    setBenchmarkLoading(true)
    setBenchmarkError('')
    try {
      const report = await requestJson<BenchmarkReport>('/api/v1/admin/system/benchmark', {
        method: 'POST',
        body: JSON.stringify({
          virtual_users: virtualUsers,
          rounds_per_user: 3,
        }),
      })
      setBenchmarkReport(report)
    } catch (err) {
      setBenchmarkError(err instanceof Error ? err.message : '压测执行失败，请检查后端状态')
    } finally {
      setBenchmarkLoading(false)
    }
  }

  const handleExportExcel = async () => {
    if (exportLoading) return
    setExportLoading(true)
    setExportMessage('')
    try {
      const response = await fetch('/api/v1/admin/reports/export', {
        method: 'GET',
        credentials: 'include',
      })
      if (!response.ok) {
        throw new Error(`导出失败（HTTP ${response.status}）`)
      }
      const blob = await response.blob()
      const downloadUrl = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      try {
        anchor.href = downloadUrl
        anchor.download = 'lan_raffle_report.xlsx'
        document.body.appendChild(anchor)
        anchor.click()
      } finally {
        anchor.remove()
        // NOTE: 延迟 1 秒回收 Blob URL，兼容 macOS Safari 异步接管文件下载流
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000)
      }
      setExportMessage('已生成并开始下载 lan_raffle_report.xlsx')
    } catch (err) {
      setExportMessage(err instanceof Error ? err.message : '导出复盘报表失败')
    } finally {
      setExportLoading(false)
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* 区块 1：三套盛典主题皮肤一键切换 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>1. 盛典主题皮肤包一键切换</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              点击切换后立即写入本机偏好，同机打开的大屏窗口无需刷新实时同步换肤
            </p>
          </div>
          <span className="pill-badge mono" style={{ fontSize: 11 }}>
            ACTIVE: {currentSkin.toUpperCase()}
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
          {THEME_OPTIONS.map((option) => {
            const selected = currentSkin === option.id
            return (
              <button
                key={option.id}
                type="button"
                onClick={() => handleSelectSkin(option.id)}
                className={selected ? 'velvet-rim-card' : 'velvet-surface'}
                style={{
                  textAlign: 'left',
                  padding: 14,
                  borderRadius: 12,
                  cursor: 'pointer',
                  color: 'var(--on-surface)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  outline: selected ? '1px solid var(--primary)' : 'none',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {option.swatches.map((hex) => (
                      <span
                        key={hex}
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 6,
                          background: hex,
                          border: '1px solid rgba(255, 255, 255, 0.24)',
                        }}
                      />
                    ))}
                  </div>
                  {selected && (
                    <span className="mono" style={{ fontSize: 11, color: 'var(--primary)', fontWeight: 700 }}>
                      使用中
                    </span>
                  )}
                </div>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>{option.name}</div>
                  <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 3 }}>
                    {option.subtitle}
                  </div>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* 区块 2：纯离线 Web Audio 分轨舞台音效控台 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>2. 分轨舞台音效试听与音量控台</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              100% 离线 Web Audio API 实时合成（零外部 MP3 依赖），支持礼花/提示/氛围三轨独立调音
            </p>
          </div>
          <button
            type="button"
            onClick={toggleMasterMuted}
            className={`btn ${masterMuted ? 'btn-danger' : 'btn-success'}`}
            style={{ fontSize: 12 }}
          >
            {masterMuted ? '总控：已静音（点此取消）' : '总控：声音开启'}
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 14, marginBottom: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>礼花轨（开奖琶音）</span>
              <strong className="mono">{Math.round(fanfareVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(fanfareVolume * 100)}
              onChange={(e) => setFanfareVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>提示轨（切场/开赛哨）</span>
              <strong className="mono">{Math.round(sfxVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(sfxVolume * 100)}
              onChange={(e) => setSfxVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <span style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>氛围轨（低频心跳脉冲）</span>
              <strong className="mono">{Math.round(bgmVolume * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(bgmVolume * 100)}
              onChange={(e) => setBgmVolume(Number(e.target.value) / 100)}
              style={{ padding: 0 }}
            />
          </label>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          <button type="button" className="btn btn-primary" onClick={playFanfare}>
            试听开奖礼花
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => playCueSfx('go')}>
            试听开赛哨音
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => playCueSfx('switch')}>
            试听切场提示
          </button>
          <button
            type="button"
            className={`btn ${ambientRunning ? 'btn-danger' : 'btn-secondary'}`}
            onClick={toggleAmbientPulse}
          >
            {ambientRunning ? '停止蓄力氛围' : '启动蓄力氛围'}
          </button>
        </div>
      </section>

      {/* 区块 3：内置 1,000 虚拟观众协程压测器 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>3. 内置 1,000 虚拟观众协程压测器</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              开场前 1 分钟一键模拟高并发局域网互动写入，校验吞吐量、P95 延迟与系统句柄上限
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {VIRTUAL_USER_OPTIONS.map((count) => (
              <button
                key={count}
                type="button"
                onClick={() => setVirtualUsers(count)}
                className={`btn mono ${virtualUsers === count ? 'btn-primary' : 'btn-secondary'}`}
                style={{ padding: '6px 12px', fontSize: 12 }}
                disabled={benchmarkLoading}
              >
                {count} 人
              </button>
            ))}
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => void handleRunBenchmark()}
              disabled={benchmarkLoading}
            >
              {benchmarkLoading ? '正在压测...' : '运行开场前 1 分钟压测'}
            </button>
          </div>
        </div>

        {benchmarkError && (
          <div style={{ color: 'var(--danger)', fontSize: 12, marginBottom: 10 }}>{benchmarkError}</div>
        )}

        {benchmarkReport && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span
                className="pill-badge"
                style={{
                  borderColor: benchmarkReport.passed
                    ? 'rgba(74, 222, 128, 0.45)'
                    : 'rgba(244, 63, 94, 0.45)',
                  color: benchmarkReport.passed ? '#86efac' : '#fda4af',
                }}
              >
                {benchmarkReport.passed ? '压测通过 · 满足现场千人并发标准' : '压测告警 · 建议检查资源与网络'}
              </span>
              <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                虚拟观众 {benchmarkReport.virtual_users} 人 · 消息总量 {benchmarkReport.total_messages} · 耗时{' '}
                {benchmarkReport.duration_ms.toFixed(1)} ms
              </span>
            </div>

            <div className="tnum" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10 }}>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>吞吐量</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.throughput_msg_per_sec.toFixed(0)} <span style={{ fontSize: 11 }}>msg/s</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>P95 延迟</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.p95_latency_ms.toFixed(2)} <span style={{ fontSize: 11 }}>ms</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>RSS 内存</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.rss_memory_mb.toFixed(1)} <span style={{ fontSize: 11 }}>MB</span>
                </div>
              </div>
              <div className="velvet-rim-card" style={{ padding: 12, borderRadius: 10 }}>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>FD 句柄上限</div>
                <div className="mono" style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>
                  {benchmarkReport.fd_soft_limit}
                </div>
              </div>
            </div>

            {benchmarkReport.notes.length > 0 && (
              <ul
                style={{
                  listStyle: 'disc',
                  paddingLeft: 18,
                  fontSize: 12,
                  color: 'var(--on-surface-variant)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                {benchmarkReport.notes.map((note, idx) => (
                  <li key={`${idx}-${note}`}>{note}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 区块 4：全景复盘 Excel 报表一键导出 */}
      <section className="velvet-surface" style={{ padding: 18, borderRadius: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <h3 style={{ fontSize: 15, fontWeight: 700 }}>4. 全景复盘 Excel 报表一键导出</h3>
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              导出本场活动完整名单、中奖核销明细与互动统计报表（<code className="mono">lan_raffle_report.xlsx</code>）
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void handleExportExcel()}
            disabled={exportLoading}
          >
            {exportLoading ? '正在生成 Excel...' : '导出复盘报表 (.xlsx)'}
          </button>
        </div>
        {exportMessage && (
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--primary)' }}>{exportMessage}</div>
        )}
      </section>
    </div>
  )
}
