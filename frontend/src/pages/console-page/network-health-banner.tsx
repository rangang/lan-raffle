import type { NetworkHealthReport } from '../../types/domain'

interface NetworkHealthBannerProps {
  network: NetworkHealthReport
  onlineCount: number
  onSelectIp: (ip: string) => Promise<void>
  onLaunchStage: () => Promise<void>
}

/**
 * 导播台顶部局域网多网卡切换器与 /22 子网掩码预警横幅
 * @param props 网卡体检报告与副屏投放动作
 * @returns 顶部组网状态栏
 */
export function NetworkHealthBanner({
  network,
  onlineCount,
  onSelectIp,
  onLaunchStage,
}: NetworkHealthBannerProps) {
  return (
    <section
      style={{
        background: 'var(--bg-panel)',
        padding: 16,
        borderRadius: 12,
        marginBottom: 16,
        border: '1px solid var(--border-subtle)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 14,
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong>局域网扫码网卡：</strong>
          <select value={network.selected_ip} onChange={(e) => void onSelectIp(e.target.value)}>
            {network.interfaces.map((iface) => (
              <option key={`${iface.name}-${iface.ip}`} value={iface.ip}>
                [{iface.is_wireless ? '无线Wi-Fi' : '有线千兆'}] {iface.name} - {iface.ip}/
                {iface.cidr_prefix} (可容纳 {iface.usable_hosts} 台)
              </option>
            ))}
          </select>
          <span style={{ fontSize: 13, color: 'var(--accent-green)' }}>
            实时 WebSocket 在线：{onlineCount} 人
          </span>
        </div>

        <button
          type="button"
          onClick={() => void onLaunchStage()}
          style={{
            padding: '10px 18px',
            background: 'var(--accent-gold)',
            color: '#111827',
          }}
        >
          一键投放无边框大屏至扩展屏
        </button>
      </div>

      {network.warnings.length > 0 && (
        <div
          style={{
            marginTop: 12,
            padding: 12,
            borderRadius: 8,
            background: 'rgba(239, 68, 68, 0.16)',
            border: '1px solid var(--accent-red)',
            color: '#fecaca',
            fontSize: 13,
          }}
        >
          {network.warnings.map((warn) => (
            <div key={warn}>组网预警：{warn}</div>
          ))}
        </div>
      )}
    </section>
  )
}
