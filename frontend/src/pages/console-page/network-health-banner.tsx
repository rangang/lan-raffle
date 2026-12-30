import { AlertTriangle, Monitor, Network, PanelRightClose, PanelRightOpen } from 'lucide-react'
import {
  Badge,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
} from '@/components/ui'
import type { NetworkHealthReport } from '@/types/domain'

interface NetworkHealthBannerProps {
  network: NetworkHealthReport
  onlineCount: number
  rightRailOpen: boolean
  onToggleRightRail: () => void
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
  rightRailOpen,
  onToggleRightRail,
  onSelectIp,
  onLaunchStage,
}: NetworkHealthBannerProps) {
  return (
    <>
      <header className="sticky top-0 z-30 flex min-h-[58px] shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border bg-[var(--surface-low)]/95 px-5 py-2 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-[linear-gradient(135deg,var(--primary),var(--accent-gold))] shadow-[0_0_10px_var(--primary)]" />
            <strong className="champagne-text text-base font-extrabold tracking-wide">
              星河抽奖 · 演播导播主控台
            </strong>
          </div>

          <Separator orientation="vertical" className="hidden h-4 sm:block" />

          <div className="flex items-center gap-2">
            <Network className="h-4 w-4 text-primary shrink-0" />
            <Select value={network.selected_ip} onValueChange={(ip) => void onSelectIp(ip)}>
              <SelectTrigger className="mono h-8 w-auto min-w-[240px] max-w-[380px] text-xs">
                <SelectValue placeholder="选择局域网广播网卡" />
              </SelectTrigger>
              <SelectContent>
                {network.interfaces.map((iface) => (
                  <SelectItem
                    key={`${iface.name}-${iface.ip}`}
                    value={iface.ip}
                    className="mono text-xs"
                  >
                    [{iface.is_wireless ? '无线' : '有线'}] {iface.name} · {iface.ip}/
                    {iface.cidr_prefix} (可连 {iface.usable_hosts} 台)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Badge variant="secondary" className="tnum gap-1.5 px-2.5 py-1 text-xs">
            <span className="live-dot" />
            <span>在线</span>
            <strong className="mono text-[var(--success)]">{onlineCount}</strong>
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onToggleRightRail}
            className="h-9 rounded-full px-3 text-xs"
            title={rightRailOpen ? '收起右侧大屏遥控栏以获得更宽工作区' : '展开右侧大屏遥控栏'}
          >
            {rightRailOpen ? (
              <>
                <PanelRightClose className="h-4 w-4" />
                <span>收起遥控栏</span>
              </>
            ) : (
              <>
                <PanelRightOpen className="h-4 w-4" />
                <span>大屏遥控</span>
              </>
            )}
          </Button>
          <Button onClick={() => void onLaunchStage()} className="rounded-full px-4">
            <Monitor className="h-4 w-4" />
            一键投放扩展屏大屏
          </Button>
        </div>
      </header>

      {network.warnings.length > 0 && (
        <div className="flex shrink-0 flex-col gap-1 border-b border-rose-500/35 bg-rose-500/12 px-5 py-2.5 text-xs text-rose-200">
          {network.warnings.map((warn) => (
            <div key={warn} className="flex items-center gap-2">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
              <span>组网预警：{warn}</span>
            </div>
          ))}
        </div>
      )}
    </>
  )
}
