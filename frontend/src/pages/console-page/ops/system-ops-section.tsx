import { type RefObject, useState } from 'react'
import {
  Activity,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Gauge,
  RefreshCw,
  Rocket,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui'
import {
  LATEST_RELEASE_PAGE_URL,
  RELEASES_URL,
  type AppUpdaterState,
} from '@/hooks/use-app-updater'
import { requestJson } from '@/services/api-client'
import type { BenchmarkReport } from '@/types/domain'
import { formatFileSize } from './ops-helpers'

const VIRTUAL_USER_OPTIONS = [200, 500, 1000] as const

function formatReleaseDate(raw?: string | null): string {
  if (!raw) return '刚刚发布'
  const parsed = new Date(raw)
  if (Number.isNaN(parsed.getTime())) return raw
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}`
}

function resolveProgressPercent(
  downloaded: number,
  total?: number | null,
  explicitPercent?: number | null,
): number | null {
  if (typeof explicitPercent === 'number' && Number.isFinite(explicitPercent)) {
    return Math.max(0, Math.min(100, Math.round(explicitPercent)))
  }
  if (typeof total === 'number' && total > 0) {
    return Math.max(0, Math.min(100, Math.round((downloaded / total) * 100)))
  }
  return null
}

interface SystemOpsSectionProps {
  updater: AppUpdaterState
  updateSectionRef?: RefObject<HTMLElement | null>
}

/**
 * 运维工具箱：千人协程压测器 + 全景复盘 Excel 报表导出 + 软件版本与自动更新
 */
export function SystemOpsSection({ updater, updateSectionRef }: SystemOpsSectionProps) {
  const [virtualUsers, setVirtualUsers] = useState<number>(1000)
  const [benchmarkLoading, setBenchmarkLoading] = useState<boolean>(false)
  const [benchmarkReport, setBenchmarkReport] = useState<BenchmarkReport | null>(null)
  const [exportLoading, setExportLoading] = useState<boolean>(false)

  const handleRunBenchmark = async () => {
    if (benchmarkLoading) return
    setBenchmarkLoading(true)
    try {
      const report = await requestJson<BenchmarkReport>('/api/v1/admin/system/benchmark', {
        method: 'POST',
        body: JSON.stringify({
          virtual_users: virtualUsers,
          rounds_per_user: 3,
        }),
      })
      setBenchmarkReport(report)
      if (report.passed) {
        toast.success(`压测通过：${report.throughput_msg_per_sec.toFixed(0)} 条/秒`)
      } else {
        toast.warning('压测完成，存在性能告警项，请查看明细')
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '压测执行失败，请检查后端状态')
    } finally {
      setBenchmarkLoading(false)
    }
  }

  const handleExportExcel = async () => {
    if (exportLoading) return
    setExportLoading(true)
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
      toast.success('复盘报表已开始下载')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '导出复盘报表失败')
    } finally {
      setExportLoading(false)
    }
  }

  const updaterBusy =
    updater.status === 'checking' ||
    updater.status === 'downloading' ||
    updater.status === 'installing' ||
    updater.status === 'restarting'

  return (
    <div className="flex flex-col gap-4">
      {/* 区块 5：内置千人虚拟观众协程压测器 */}
      <Card variant="glass">
        <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
          <CardTitle className="flex items-center gap-2 text-[15px]">
            <Gauge className="h-4 w-4 text-primary" />
            高并发压测自检
          </CardTitle>
          <div className="flex flex-wrap items-center gap-1.5">
            {VIRTUAL_USER_OPTIONS.map((count) => (
              <Button
                key={count}
                type="button"
                size="sm"
                variant={virtualUsers === count ? 'default' : 'secondary'}
                disabled={benchmarkLoading}
                onClick={() => setVirtualUsers(count)}
                className="mono"
              >
                {count} 人
              </Button>
            ))}
            <Button
              type="button"
              size="sm"
              disabled={benchmarkLoading}
              onClick={() => void handleRunBenchmark()}
            >
              <Activity className="h-3.5 w-3.5" />
              {benchmarkLoading ? '正在压测...' : '运行开场前压测'}
            </Button>
          </div>
        </CardHeader>

        {benchmarkReport && (
          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant={benchmarkReport.passed ? 'success' : 'destructive'}>
                {benchmarkReport.passed
                  ? '压测通过 · 满足现场千人并发标准'
                  : '压测告警 · 建议检查资源与网络'}
              </Badge>
              <span className="mono text-[11px] text-muted-foreground">
                虚拟观众 {benchmarkReport.virtual_users} 人 · 消息总量{' '}
                {benchmarkReport.total_messages} · 耗时 {benchmarkReport.duration_ms.toFixed(1)} 毫秒
              </span>
            </div>

            <div className="tnum grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <Card variant="velvet" className="rounded-xl p-3">
                <div className="text-[11px] text-muted-foreground">吞吐量</div>
                <div className="mono mt-1 text-lg font-bold">
                  {benchmarkReport.throughput_msg_per_sec.toFixed(0)}{' '}
                  <span className="text-[11px] font-normal text-muted-foreground">条/秒</span>
                </div>
              </Card>
              <Card variant="velvet" className="rounded-xl p-3">
                <div className="text-[11px] text-muted-foreground">95% 分位延迟</div>
                <div className="mono mt-1 text-lg font-bold">
                  {benchmarkReport.p95_latency_ms.toFixed(2)}{' '}
                  <span className="text-[11px] font-normal text-muted-foreground">毫秒</span>
                </div>
              </Card>
              <Card variant="velvet" className="rounded-xl p-3">
                <div className="text-[11px] text-muted-foreground">内存占用</div>
                <div className="mono mt-1 text-lg font-bold">
                  {benchmarkReport.rss_memory_mb.toFixed(1)}{' '}
                  <span className="text-[11px] font-normal text-muted-foreground">MB</span>
                </div>
              </Card>
              <Card variant="velvet" className="rounded-xl p-3">
                <div className="text-[11px] text-muted-foreground">句柄上限</div>
                <div className="mono mt-1 text-lg font-bold">{benchmarkReport.fd_soft_limit}</div>
              </Card>
            </div>

            {benchmarkReport.notes.length > 0 && (
              <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">
                {benchmarkReport.notes.map((note, idx) => (
                  <li key={`${idx}-${note}`}>{note}</li>
                ))}
              </ul>
            )}
          </CardContent>
        )}
      </Card>

      {/* 区块 6：全景复盘报表一键导出 */}
      <Card variant="glass">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-[15px] font-bold">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            全景复盘报表导出
          </div>
          <Button type="button" disabled={exportLoading} onClick={() => void handleExportExcel()}>
            <Download className="h-3.5 w-3.5" />
            {exportLoading ? '正在导出...' : '导出复盘报表'}
          </Button>
        </CardContent>
      </Card>

      {/* 区块 7：软件版本与自动更新 */}
      <section id="ops-app-updater-card" ref={updateSectionRef}>
        <Card variant="velvet">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0 pb-3">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="flex items-center gap-2 text-[15px]">
                <Rocket className="h-4 w-4 text-primary" />
                软件版本与更新
              </CardTitle>
              <Badge variant={updater.isDesktopApp ? 'gold' : 'secondary'} className="mono">
                {updater.isDesktopApp ? '桌面客户端' : '浏览器预览'}
              </Badge>
              <Badge variant="outline" className="mono">
                当前版本 v{updater.currentVersion}
              </Badge>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={updaterBusy}
                onClick={() => void updater.checkForUpdate()}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${updater.status === 'checking' ? 'animate-spin' : ''}`} />
                {updater.status === 'checking' ? '检查中...' : '检查更新'}
              </Button>
              <Button type="button" size="sm" variant="secondary" asChild>
                <a href={RELEASES_URL} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" />
                  版本发布页
                </a>
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {updater.status === 'up_to_date' && (
                  <Badge variant="success">已是最新版本（v{updater.currentVersion}）</Badge>
                )}
                {updater.status === 'idle' && (
                  <span className="text-muted-foreground">点击「检查更新」可实时查询最新正式版本</span>
                )}
                {updater.status === 'checking' && (
                  <span className="text-[var(--secondary)]">正在连接更新源校验版本清单...</span>
                )}
                {(updater.status === 'available' ||
                  updater.status === 'downloading' ||
                  updater.status === 'installing' ||
                  updater.status === 'restarting') &&
                  updater.updateInfo?.version && (
                    <Badge variant="gold">发现新版本 v{updater.updateInfo.version}</Badge>
                  )}
              </div>
              {updater.lastCheckedAt && (
                <span className="mono text-[11px] text-muted-foreground">
                  上次检查：{updater.lastCheckedAt}
                </span>
              )}
            </div>

            {updater.updateInfo?.available && (
              <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-low)]/75 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-baseline gap-2.5">
                    <strong className="champagne-text mono text-base">
                      v{updater.updateInfo.version || '新版本'}
                    </strong>
                    <span className="text-xs text-muted-foreground">
                      发布日期：{formatReleaseDate(updater.updateInfo.pub_date)}
                    </span>
                  </div>

                  {updater.isDesktopApp ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={
                        updater.status === 'downloading' ||
                        updater.status === 'installing' ||
                        updater.status === 'restarting'
                      }
                      onClick={() => void updater.installUpdate()}
                    >
                      {updater.status === 'downloading'
                        ? '正在下载安装包...'
                        : updater.status === 'installing'
                          ? '正在校验并安装...'
                          : updater.status === 'restarting'
                            ? '即将重启客户端...'
                            : '立即下载并重启更新'}
                    </Button>
                  ) : (
                    <Button type="button" size="sm" asChild>
                      <a href={LATEST_RELEASE_PAGE_URL} target="_blank" rel="noreferrer">
                        <ExternalLink className="h-3.5 w-3.5" />
                        下载安装包
                      </a>
                    </Button>
                  )}
                </div>

                {!updater.isDesktopApp && (
                  <p className="text-xs text-muted-foreground">
                    浏览器预览模式不支持自动安装，请前往下载对应系统安装包。
                  </p>
                )}

                <div>
                  <div className="mb-1.5 text-xs font-semibold text-foreground">更新日志</div>
                  <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border/70 bg-[var(--surface)]/75 p-3 text-xs leading-relaxed text-muted-foreground">
                    {updater.updateInfo.notes?.trim() || '包含稳定性改进与体验优化。'}
                  </div>
                </div>

                {updater.isDesktopApp &&
                  (updater.status === 'downloading' ||
                    updater.status === 'installing' ||
                    updater.status === 'restarting' ||
                    updater.progress) &&
                  (() => {
                    const downloaded = updater.progress?.downloaded ?? 0
                    const total = updater.progress?.total ?? null
                    const percent =
                      updater.status === 'installing' || updater.status === 'restarting'
                        ? 100
                        : resolveProgressPercent(downloaded, total, updater.progress?.percent)
                    const stageText =
                      updater.status === 'restarting'
                        ? '更新已安装完成，正在重启应用...'
                        : updater.status === 'installing'
                          ? '下载完成，正在验证签名并安装更新...'
                          : '正在下载更新包...'

                    return (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[var(--secondary)]">{stageText}</span>
                          <span className="mono text-[11px] text-muted-foreground">
                            {percent !== null ? `${percent}%` : '计算中...'} ·{' '}
                            {formatFileSize(downloaded)}
                            {typeof total === 'number' && total > 0
                              ? ` / ${formatFileSize(total)}`
                              : ''}
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-[linear-gradient(90deg,var(--primary),var(--accent-gold))] transition-all duration-200"
                            style={{ width: `${percent ?? 18}%` }}
                          />
                        </div>
                      </div>
                    )
                  })()}
              </div>
            )}

            {updater.status === 'error' && (
              <div className="rounded-xl border border-rose-500/45 bg-rose-950/40 p-3 text-xs leading-relaxed text-rose-300">
                <div className="font-bold">
                  {updater.errorMessage || '检查更新失败，无法连接更新源'}
                </div>
                <div className="text-rose-200/80">
                  提示：离线局域网环境下不影响现场抽奖与游戏正常使用。
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  )
}
