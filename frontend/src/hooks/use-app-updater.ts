import { useCallback, useEffect, useRef, useState } from 'react'

export const RELEASES_URL = 'https://github.com/rangang/lan-raffle/releases'
export const LATEST_RELEASE_PAGE_URL = 'https://github.com/rangang/lan-raffle/releases/latest'
export const ACCELERATED_MANIFEST_URL = 'https://dl-raffle.ggbbx.cn/latest.json'

const GITHUB_LATEST_RELEASE_API = 'https://api.github.com/repos/rangang/lan-raffle/releases/latest'
const DEFAULT_FALLBACK_VERSION = '1.0.6'
const GITHUB_FETCH_TIMEOUT_MS = 8000

/**
 * 更新检查结果信息（与 Rust 端命令返回值及事件载荷保持字段一致）
 */
export interface UpdateInfo {
  current_version: string
  available: boolean
  version?: string | null
  notes?: string | null
  pub_date?: string | null
}

/**
 * 更新下载与安装进度信息
 */
export interface UpdateProgress {
  stage: string
  downloaded: number
  total?: number | null
  percent?: number | null
}

/**
 * 更新器生命周期状态
 */
export type UpdaterStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'installing'
  | 'restarting'
  | 'error'

/**
 * 供导播台页面与运维面板共享的更新器状态与操作接口
 */
export interface AppUpdaterState {
  isDesktopApp: boolean
  currentVersion: string
  status: UpdaterStatus
  updateInfo: UpdateInfo | null
  progress: UpdateProgress | null
  errorMessage: string
  lastCheckedAt: string | null
  checkForUpdate: () => Promise<void>
  installUpdate: () => Promise<void>
}

interface TauriEvent<T> {
  payload: T
}

type TauriUnlistenFn = () => void

interface TauriWindow extends Window {
  __TAURI__?: {
    core?: {
      invoke: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>
    }
    event?: {
      listen: <T = unknown>(
        event: string,
        handler: (event: TauriEvent<T>) => void,
      ) => Promise<TauriUnlistenFn>
    }
  }
}

interface GitHubLatestReleaseResponse {
  tag_name?: string
  body?: string
  published_at?: string
}

/**
 * 检测当前页面是否运行在具备 Tauri 全局桥接能力的桌面端容器中
 * @returns 是否为桌面客户端环境
 */
function isTauriDesktopRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    Boolean((window as TauriWindow).__TAURI__?.core?.invoke)
  )
}

/**
 * 去除版本号前导 v/V 与空白字符
 * @param raw 原始版本字符串
 * @returns 归一化后的纯版本号
 */
export function normalizeVersion(raw?: string | null): string {
  if (!raw) return DEFAULT_FALLBACK_VERSION
  const cleaned = raw.trim().replace(/^v/i, '')
  return cleaned || DEFAULT_FALLBACK_VERSION
}

/**
 * 比较两个语义化版本号（支持 x.y.z 与预发布后缀）
 * @param candidate 候选版本号（通常为远程最新版本）
 * @param current 当前本地版本号
 * @returns 大于 0 表示 candidate 更新，0 表示相同，小于 0 表示更旧
 */
export function compareSemver(candidate: string, current: string): number {
  const parse = (ver: string) => {
    const normalized = normalizeVersion(ver)
    const [corePart, prePart = ''] = normalized.split('-', 2)
    const nums = corePart.split('.').map((seg) => {
      const parsed = Number.parseInt(seg, 10)
      return Number.isFinite(parsed) ? parsed : 0
    })
    while (nums.length < 3) nums.push(0)
    return { nums, prePart }
  }

  const a = parse(candidate)
  const b = parse(current)
  const maxLen = Math.max(a.nums.length, b.nums.length)
  for (let i = 0; i < maxLen; i += 1) {
    const diff = (a.nums[i] ?? 0) - (b.nums[i] ?? 0)
    if (diff !== 0) return diff
  }

  // NOTE: 主版本号一致时，正式版高于预发布版（例如 1.1.0 > 1.1.0-beta.1）
  if (!a.prePart && b.prePart) return 1
  if (a.prePart && !b.prePart) return -1
  if (a.prePart === b.prePart) return 0
  return a.prePart.localeCompare(b.prePart)
}

/**
 * 格式化当前检查时间为本地 HH:mm:ss 字符串
 * @returns 格式化后的时间字符串
 */
function formatNowTime(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
}

/**
 * 将 Rust 端进度事件 stage 映射为前端更新器状态
 * @param stage Rust 端上报的阶段名称
 * @returns 映射后的 UpdaterStatus
 */
function mapProgressStageToStatus(stage: string): UpdaterStatus {
  const lower = stage.trim().toLowerCase()
  if (lower.includes('restart') || lower.includes('relaunch')) {
    return 'restarting'
  }
  if (lower.includes('install') || lower === 'finished' || lower === 'ready') {
    return 'installing'
  }
  if (lower.includes('error') || lower.includes('fail')) {
    return 'error'
  }
  return 'downloading'
}

/**
 * 将桌面端更新检查/安装异常转换为可读的中文提示
 * @param err 捕获到的原始错误
 * @param actionLabel 当前动作描述
 * @returns 面向导播员的友好提示文案
 */
function formatDesktopUpdaterError(err: unknown, actionLabel: string): string {
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : ''
  const lower = raw.toLowerCase()
  if (
    lower.includes('network') ||
    lower.includes('dns') ||
    lower.includes('connect') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('offline') ||
    lower.includes('failed to fetch') ||
    lower.includes('error sending request')
  ) {
    return `${actionLabel}失败：当前处于离线局域网或无法连接更新源，请检查外网连接后重试`
  }
  if (raw) {
    return `${actionLabel}失败：${raw}`
  }
  return `${actionLabel}失败，请稍后重试`
}

/**
 * 导播台应用版本与自动更新 Hook
 * - 桌面端（Tauri）：通过 window.__TAURI__ 零额外依赖桥接 Rust 更新命令与事件
 * - 浏览器端：通过 GitHub Releases API 检查最新版本并引导跳转下载页
 * @returns 更新器状态与检查/安装操作方法
 */
export function useAppUpdater(): AppUpdaterState {
  const [isDesktopApp] = useState<boolean>(() => isTauriDesktopRuntime())
  const [currentVersion, setCurrentVersion] = useState<string>(DEFAULT_FALLBACK_VERSION)
  const [status, setStatus] = useState<UpdaterStatus>('idle')
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null)
  const [progress, setProgress] = useState<UpdateProgress | null>(null)
  const [errorMessage, setErrorMessage] = useState<string>('')
  const [lastCheckedAt, setLastCheckedAt] = useState<string | null>(null)

  const statusRef = useRef<UpdaterStatus>(status)
  statusRef.current = status

  const currentVersionRef = useRef<string>(currentVersion)
  currentVersionRef.current = currentVersion

  // NOTE: 桌面端初始化时读取当前版本号与启动静默检查缓存，并订阅 Rust 推送的更新与进度事件
  useEffect(() => {
    if (!isDesktopApp) return
    const tauri = (window as TauriWindow).__TAURI__
    const invoke = tauri?.core?.invoke
    if (!invoke) return

    let disposed = false
    const unlistenFns: TauriUnlistenFn[] = []

    const initDesktopUpdater = async () => {
      try {
        const version = await invoke<string>('get_app_version')
        if (!disposed && version) {
          setCurrentVersion(normalizeVersion(version))
        }
      } catch {
        // NOTE: 获取版本失败时保留默认版本号，不影响主控台正常使用
      }

      try {
        const cached = await invoke<UpdateInfo | null>('get_cached_update')
        if (!disposed && cached) {
          if (cached.current_version) {
            setCurrentVersion(normalizeVersion(cached.current_version))
          }
          setUpdateInfo(cached)
          if (cached.available) {
            setStatus('available')
          }
        }
      } catch {
        // NOTE: 静默缓存不存在或尚未完成检查时忽略即可
      }

      const listen = tauri?.event?.listen
      if (!listen) return

      try {
        const unlistenAvailable = await listen<UpdateInfo>('app-update-available', (event) => {
          if (disposed || !event.payload) return
          const info = event.payload
          if (info.current_version) {
            setCurrentVersion(normalizeVersion(info.current_version))
          }
          setUpdateInfo(info)
          setLastCheckedAt(formatNowTime())
          // 正在下载/安装/重启过程中不要被后台静默通知覆盖状态
          const activeStatus = statusRef.current
          if (
            activeStatus !== 'downloading' &&
            activeStatus !== 'installing' &&
            activeStatus !== 'restarting'
          ) {
            setStatus(info.available ? 'available' : 'up_to_date')
          }
        })
        if (disposed) {
          unlistenAvailable()
        } else {
          unlistenFns.push(unlistenAvailable)
        }
      } catch {
        // 忽略事件订阅失败，手动检查仍可正常工作
      }

      try {
        const unlistenProgress = await listen<UpdateProgress>('app-update-progress', (event) => {
          if (disposed || !event.payload) return
          const nextProgress = event.payload
          setProgress(nextProgress)
          const mappedStatus = mapProgressStageToStatus(nextProgress.stage)
          setStatus(mappedStatus)
        })
        if (disposed) {
          unlistenProgress()
        } else {
          unlistenFns.push(unlistenProgress)
        }
      } catch {
        // 忽略事件订阅失败
      }
    }

    void initDesktopUpdater()

    return () => {
      disposed = true
      for (const unlisten of unlistenFns) {
        try {
          unlisten()
        } catch {
          // 卸载清理时忽略已失效监听器异常
        }
      }
    }
  }, [isDesktopApp])

  const checkForUpdate = useCallback(async () => {
    const active = statusRef.current
    if (
      active === 'checking' ||
      active === 'downloading' ||
      active === 'installing' ||
      active === 'restarting'
    ) {
      return
    }

    setStatus('checking')
    setErrorMessage('')
    setProgress(null)

    if (isDesktopApp) {
      const invoke = (window as TauriWindow).__TAURI__?.core?.invoke
      if (!invoke) {
        setStatus('error')
        setErrorMessage('未检测到桌面端更新通道，请重启客户端后重试')
        return
      }
      try {
        const result = await invoke<UpdateInfo>('check_app_update')
        if (result.current_version) {
          setCurrentVersion(normalizeVersion(result.current_version))
        }
        setUpdateInfo(result)
        setLastCheckedAt(formatNowTime())
        setStatus(result.available ? 'available' : 'up_to_date')
      } catch (err) {
        setStatus('error')
        setErrorMessage(formatDesktopUpdaterError(err, '检查更新'))
      }
      return
    }

    // 纯浏览器模式：优先通过国内加速清单检查，失败时自动降级回退至 GitHub Releases API
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setStatus('error')
      setErrorMessage('当前处于离线局域网，无法连接更新服务检查更新')
      return
    }

    const controller = new AbortController()
    const timeoutId = window.setTimeout(() => controller.abort(), GITHUB_FETCH_TIMEOUT_MS)

    try {
      const localVer = currentVersionRef.current

      // 优先尝试 Cloudflare Worker 国内加速清单（https://dl-raffle.ggbbx.cn/latest.json）
      try {
        const accelResp = await fetch(ACCELERATED_MANIFEST_URL, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          signal: controller.signal,
        })
        if (accelResp.ok) {
          const manifest = (await accelResp.json()) as {
            version?: string
            notes?: string | null
            pub_date?: string | null
          }
          if (manifest && typeof manifest.version === 'string' && manifest.version.trim()) {
            const latestVersion = normalizeVersion(manifest.version)
            const hasNewer = compareSemver(latestVersion, localVer) > 0
            setUpdateInfo({
              current_version: localVer,
              available: hasNewer,
              version: latestVersion,
              notes: manifest.notes ?? null,
              pub_date: manifest.pub_date ?? null,
            })
            setLastCheckedAt(formatNowTime())
            setStatus(hasNewer ? 'available' : 'up_to_date')
            return
          }
        }
      } catch {
        // NOTE: 加速通道暂不可用时静默回退至 GitHub Releases 官方接口
      }

      const response = await fetch(GITHUB_LATEST_RELEASE_API, {
        method: 'GET',
        headers: { Accept: 'application/vnd.github+json' },
        signal: controller.signal,
      })

      if (response.status === 404) {
        setUpdateInfo({
          current_version: localVer,
          available: false,
          version: localVer,
          notes: null,
          pub_date: null,
        })
        setLastCheckedAt(formatNowTime())
        setStatus('up_to_date')
        return
      }

      if (!response.ok) {
        throw new Error(`GitHub API 返回异常状态（HTTP ${response.status}）`)
      }

      const data = (await response.json()) as GitHubLatestReleaseResponse
      const latestVersion = normalizeVersion(data.tag_name)
      const hasNewer = compareSemver(latestVersion, localVer) > 0

      setUpdateInfo({
        current_version: localVer,
        available: hasNewer,
        version: latestVersion,
        notes: data.body ?? null,
        pub_date: data.published_at ?? null,
      })
      setLastCheckedAt(formatNowTime())
      setStatus(hasNewer ? 'available' : 'up_to_date')
    } catch (err) {
      setStatus('error')
      const isAbortOrNetwork =
        err instanceof DOMException ||
        err instanceof TypeError ||
        (err instanceof Error && /network|fetch|abort/i.test(err.message))
      if (isAbortOrNetwork) {
        setErrorMessage('当前处于离线局域网，无法连接 GitHub 检查更新')
      } else {
        setErrorMessage(err instanceof Error ? err.message : '检查 GitHub 发布版本失败')
      }
    } finally {
      window.clearTimeout(timeoutId)
    }
  }, [isDesktopApp])

  const installUpdate = useCallback(async () => {
    if (!isDesktopApp) {
      window.open(LATEST_RELEASE_PAGE_URL, '_blank', 'noopener,noreferrer')
      return
    }

    const active = statusRef.current
    if (active === 'downloading' || active === 'installing' || active === 'restarting') {
      return
    }

    const invoke = (window as TauriWindow).__TAURI__?.core?.invoke
    if (!invoke) {
      setStatus('error')
      setErrorMessage('未检测到桌面端安装通道，请前往 GitHub Releases 手动下载安装包')
      return
    }

    setErrorMessage('')
    setStatus('downloading')
    setProgress({
      stage: 'downloading',
      downloaded: 0,
      total: null,
      percent: 0,
    })

    try {
      await invoke<void>('install_app_update')
      // NOTE: 若 Rust 端完成安装后尚未立即重启进程，前端进入重启提示态避免重复点击
      if (statusRef.current !== 'error') {
        setStatus('restarting')
      }
    } catch (err) {
      setStatus('error')
      setErrorMessage(formatDesktopUpdaterError(err, '下载并安装更新'))
    }
  }, [isDesktopApp])

  return {
    isDesktopApp,
    currentVersion,
    status,
    updateInfo,
    progress,
    errorMessage,
    lastCheckedAt,
    checkForUpdate,
    installUpdate,
  }
}
