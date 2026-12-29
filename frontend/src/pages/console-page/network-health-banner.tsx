import { LanIcon, MonitorIcon } from '../../components/icons'
import type { NetworkHealthReport } from '../../types/domain'

interface NetworkHealthBannerProps {
  network: NetworkHealthReport
  onlineCount: number
  onSelectIp: (ip: string) => Promise<void>
  onLaunchStage: () => Promise<void>
}

/**
 * 导播控制台演播厅顶栏：多网卡切换、实时在线计数、一键投放扩展屏大屏与 /22 子网掩码预警条
 * @param props 网卡体检报告与副屏投放动作
 * @returns 顶栏与组网告警区域
 */
export function NetworkHealthBanner({
  network,
  onlineCount,
  onSelectIp,
  onLaunchStage,
}: NetworkHealthBannerProps) {
  return (
    <>
      <header
        style={{
          minHeight: 58,
          padding: '8px 20px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          background: 'var(--surface-low)',
          borderBottom: '1px solid var(--outline-variant)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <strong className="champagne-text" style={{ fontSize: 16, letterSpacing: 0.5 }}>
            星河抽奖 · 演播导播主控台
          </strong>
          <span style={{ width: 1, height: 14, background: 'var(--outline-variant)' }} />
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: 'var(--primary)', display: 'inline-flex' }}>
              <LanIcon size={15} />
            </span>
            <select
              value={network.selected_ip}
              onChange={(e) => void onSelectIp(e.target.value)}
              className="mono"
              style={{ padding: '6px 10px', fontSize: 12 }}
            >
              {network.interfaces.map((iface) => (
                <option key={`${iface.name}-${iface.ip}`} value={iface.ip}>
                  [{iface.is_wireless ? '无线Wi-Fi' : '千兆有线'}] {iface.name} · {iface.ip}/
                  {iface.cidr_prefix} ({iface.usable_hosts} IP)
                </option>
              ))}
            </select>
          </div>
          <span className="pill-badge tnum" style={{ padding: '4px 10px' }}>
            <span className="live-dot" />
            WS 在线 <strong className="mono" style={{ color: 'var(--success)' }}>{onlineCount}</strong>
          </span>
        </div>

        <button
          type="button"
          onClick={() => void onLaunchStage()}
          className="btn btn-primary"
          style={{ borderRadius: 999, padding: '8px 18px' }}
        >
          <MonitorIcon size={15} />
          一键投放扩展屏大屏
        </button>
      </header>

      {network.warnings.length > 0 && (
        <div
          style={{
            padding: '10px 20px',
            background: 'rgba(244, 63, 94, 0.12)',
            borderBottom: '1px solid rgba(244, 63, 94, 0.35)',
            color: '#fecdd3',
            fontSize: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
          }}
        >
          {network.warnings.map((warn) => (
            <div key={warn}>组网预警：{warn}</div>
          ))}
        </div>
      )}
    </>
  )
}
