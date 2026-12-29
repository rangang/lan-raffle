/**
 * 星河盛典（LAN Raffle）发布版本与双通道下载链接解析工具
 * 优先从 Cloudflare Worker 国内加速通道动态读取真实 Release 资产清单，
 * 异常或未发版时静默降级至 latest.json 或内置默认版本，保证下载页永不报错
 */

export const DEFAULT_VERSION = '1.0.5'
export const SITE_URL = 'https://raffle.ggbbx.cn'
export const GITHUB_REPO_URL = 'https://github.com/rangang/lan-raffle'
export const GITHUB_RELEASES_URL = `${GITHUB_REPO_URL}/releases`
export const GITHUB_LATEST_RELEASE_URL = `${GITHUB_REPO_URL}/releases/latest`
export const ACCELERATED_BASE_URL = 'https://dl-raffle.ggbbx.cn'
export const ACCELERATED_MANIFEST_URL = `${ACCELERATED_BASE_URL}/latest.json`
export const ACCELERATED_ASSETS_URL = `${ACCELERATED_BASE_URL}/release-assets.json`
export const GITHUB_MANIFEST_URL = `${GITHUB_REPO_URL}/releases/latest/download/latest.json`

export interface PlatformAsset {
  fileName: string
  sizeText: string
  acceleratedUrl: string
  githubUrl: string
}

export interface DownloadAssetsBundle {
  version: string
  tag: string
  releasesPageUrl: string
  isLiveFetched: boolean
  platforms: {
    macArm64: PlatformAsset
    macX64: PlatformAsset
    winX64: PlatformAsset
  }
}

interface WorkerReleaseAsset {
  name: string
  size?: number
  acceleratedUrl: string
  githubUrl: string
}

interface WorkerReleaseAssetsResponse {
  tag?: string
  version?: string
  assets?: WorkerReleaseAsset[]
}

const SEMVER_PATTERN = /^v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/

/**
 * 规范化语义化版本号（去除前缀 v）
 * @param raw 原始版本字符串
 * @returns 规范化版本号或 null
 */
export function parseSemver(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const match = raw.trim().match(SEMVER_PATTERN)
  return match ? match[1] : null
}

/**
 * 格式化文件字节大小为 MB 可读文本
 * @param bytes 字节数
 * @returns 格式化文本，无有效大小时返回空字符串
 */
function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ''
  const mb = bytes / (1024 * 1024)
  return `${mb.toFixed(1)} MB`
}

/**
 * 构造默认回退版本的单文件双通道链接
 */
function buildFallbackAsset(tag: string, fileName: string): PlatformAsset {
  const encoded = encodeURIComponent(fileName)
  return {
    fileName,
    sizeText: '',
    acceleratedUrl: `${ACCELERATED_BASE_URL}/releases/download/${tag}/${encoded}`,
    githubUrl: `${GITHUB_REPO_URL}/releases/download/${tag}/${encoded}`,
  }
}

/**
 * 根据版本号生成默认三端双通道安装包信息
 * @param version 语义化版本号
 */
export function buildDefaultDownloadBundle(version: string = DEFAULT_VERSION): DownloadAssetsBundle {
  const normalized = parseSemver(version) ?? DEFAULT_VERSION
  const tag = `v${normalized}`
  return {
    version: normalized,
    tag,
    releasesPageUrl: GITHUB_LATEST_RELEASE_URL,
    isLiveFetched: false,
    platforms: {
      macArm64: buildFallbackAsset(tag, `XingHeRaffle_${normalized}_aarch64.dmg`),
      macX64: buildFallbackAsset(tag, `XingHeRaffle_${normalized}_x64.dmg`),
      winX64: buildFallbackAsset(tag, `XingHeRaffle_${normalized}_x64-setup.exe`),
    },
  }
}

/**
 * 从加速接口返回的真实资产列表中按后缀匹配三平台安装包
 */
function mapWorkerAssetsToBundle(payload: WorkerReleaseAssetsResponse): DownloadAssetsBundle | null {
  const version = parseSemver(payload.version ?? payload.tag)
  if (!version) return null

  const fallback = buildDefaultDownloadBundle(version)
  const list = Array.isArray(payload.assets) ? payload.assets : []

  const pick = (matcher: (name: string) => boolean, defaultAsset: PlatformAsset): PlatformAsset => {
    const found = list.find((a) => typeof a?.name === 'string' && matcher(a.name.toLowerCase()))
    if (!found) return defaultAsset
    return {
      fileName: found.name,
      sizeText: formatFileSize(found.size),
      acceleratedUrl: found.acceleratedUrl,
      githubUrl: found.githubUrl,
    }
  }

  return {
    version,
    tag: `v${version}`,
    releasesPageUrl: GITHUB_LATEST_RELEASE_URL,
    isLiveFetched: list.length > 0,
    platforms: {
      macArm64: pick((n) => n.endsWith('_aarch64.dmg') || n.includes('aarch64') && n.endsWith('.dmg'), fallback.platforms.macArm64),
      macX64: pick((n) => n.endsWith('_x64.dmg') || (n.includes('x64') && n.endsWith('.dmg')), fallback.platforms.macX64),
      winX64: pick(
        (n) => n.endsWith('-setup.exe') || n.endsWith('.msi'),
        fallback.platforms.winX64,
      ),
    },
  }
}

/**
 * 带超时控制的 JSON 拉取辅助函数
 */
async function fetchJsonWithTimeout<T>(url: string, timeoutMs: number): Promise<T | null> {
  if (typeof fetch !== 'function') return null
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined
  try {
    const resp = await fetch(url, { signal: controller?.signal })
    if (!resp.ok) return null
    return (await resp.json()) as T
  } catch {
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * 动态拉取最新 Release 双通道安装包信息：
 * 1. 优先请求 dl-raffle.ggbbx.cn/release-assets.json（可拿到真实文件名与体积）
 * 2. 失败时回退请求 dl-raffle.ggbbx.cn/latest.json 或 GitHub latest.json 解析版本号
 * 3. 仍失败时静默降级至 DEFAULT_VERSION
 */
export async function fetchLatestDownloadBundle(timeoutMs: number = 3500): Promise<DownloadAssetsBundle> {
  const assetsData = await fetchJsonWithTimeout<WorkerReleaseAssetsResponse>(
    ACCELERATED_ASSETS_URL,
    timeoutMs,
  )
  if (assetsData) {
    const mapped = mapWorkerAssetsToBundle(assetsData)
    if (mapped) return mapped
  }

  for (const manifestUrl of [ACCELERATED_MANIFEST_URL, GITHUB_MANIFEST_URL]) {
    const manifest = await fetchJsonWithTimeout<{ version?: string }>(manifestUrl, timeoutMs)
    const ver = parseSemver(manifest?.version)
    if (ver) {
      return buildDefaultDownloadBundle(ver)
    }
  }

  return buildDefaultDownloadBundle(DEFAULT_VERSION)
}
