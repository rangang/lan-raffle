/**
 * 星河盛典 · 局域网互动抽奖现场系统（LAN Raffle）
 * Cloudflare Worker 自动更新与国内加速下载代理
 *
 * 作用：
 * 1. 仅白名单代理 GitHub 仓库 rangang/lan-raffle 的 Releases 资产，防止被盗刷为公共代理；
 * 2. 访问 /latest.json 时，自动将各平台更新包下载链接改写为当前加速域名（如 https://dl-raffle.ggbbx.cn/...），
 *    实现客户端检查更新与安装包下载全链路国内加速；
 * 3. 访问 /release-assets.json 时，返回最新版本及各平台真实安装包文件名与双通道下载链接，供官网下载页动态渲染；
 * 4. 安装包采用流式透传并保留 Content-Length 与 Range 断点续传头，确保客户端与浏览器可准确显示进度条。
 */

const GITHUB_OWNER = 'rangang'
const GITHUB_REPO = 'lan-raffle'
const RELEASE_PREFIX = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}/releases/`
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/releases/latest`
const USER_AGENT = 'LanRaffle-Updater-Proxy/1.0'

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, HEAD, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Range',
}

export default {
  async fetch(request) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: CORS_HEADERS })
    }

    const reqUrl = new URL(request.url)
    const pathname = reqUrl.pathname

    // 解码后拦截路径穿越（包括 %2e%2e），防止绕过仓库白名单
    let decodedPath = pathname
    try {
      decodedPath = decodeURIComponent(pathname)
    } catch {
      return new Response('Bad Request', { status: 400, headers: CORS_HEADERS })
    }
    if (pathname.includes('..') || decodedPath.includes('..')) {
      return new Response('Bad Request', { status: 400, headers: CORS_HEADERS })
    }

    // 1. 根目录健康检查
    if (pathname === '/' || pathname === '/health') {
      return new Response(
        JSON.stringify(
          {
            service: 'lan-raffle-updater-proxy',
            repo: `${GITHUB_OWNER}/${GITHUB_REPO}`,
            endpoint: `${reqUrl.origin}/latest.json`,
            assetsEndpoint: `${reqUrl.origin}/release-assets.json`,
          },
          null,
          2,
        ),
        {
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'no-store',
            ...CORS_HEADERS,
          },
        },
      )
    }

    try {
      // 2. latest.json：拉取 Tauri 自动更新清单并将各平台下载地址改写为当前加速域名
      if (
        pathname === '/latest.json' ||
        pathname === '/releases/latest/download/latest.json'
      ) {
        const upstreamUrl = `${RELEASE_PREFIX}latest/download/latest.json`
        const upstreamResp = await fetch(upstreamUrl, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(10000),
          headers: {
            'user-agent': USER_AGENT,
            accept: 'application/json',
          },
          cf: { cacheTtl: 180, cacheEverything: true },
        })

        if (!upstreamResp.ok) {
          return new Response(`Upstream error: ${upstreamResp.status}`, {
            status: upstreamResp.status,
            headers: CORS_HEADERS,
          })
        }

        let manifest
        try {
          manifest = await upstreamResp.json()
        } catch {
          return new Response('Bad Gateway: invalid upstream JSON', {
            status: 502,
            headers: CORS_HEADERS,
          })
        }

        if (manifest && typeof manifest === 'object' && manifest.platforms) {
          for (const key of Object.keys(manifest.platforms)) {
            const item = manifest.platforms[key]
            if (item && typeof item.url === 'string' && item.url.startsWith(RELEASE_PREFIX)) {
              const relPath = item.url.slice(RELEASE_PREFIX.length)
              item.url = `${reqUrl.origin}/releases/${relPath}`
            }
          }
        }

        return new Response(JSON.stringify(manifest, null, 2), {
          status: 200,
          headers: {
            'content-type': 'application/json; charset=utf-8',
            'cache-control': 'public, max-age=300',
            ...CORS_HEADERS,
          },
        })
      }

      // 3. release-assets.json：供官网下载页动态读取最新 Release 真实资产列表（精准适配中文或转义文件名）
      if (pathname === '/release-assets.json') {
        const upstreamResp = await fetch(LATEST_RELEASE_API, {
          method: 'GET',
          redirect: 'follow',
          signal: AbortSignal.timeout(10000),
          headers: {
            'user-agent': USER_AGENT,
            accept: 'application/vnd.github+json',
          },
          cf: { cacheTtl: 300, cacheEverything: true },
        })

        if (!upstreamResp.ok) {
          return new Response(`Upstream error: ${upstreamResp.status}`, {
            status: upstreamResp.status,
            headers: CORS_HEADERS,
          })
        }

        const release = await upstreamResp.json()
        const tag = typeof release.tag_name === 'string' ? release.tag_name : 'v1.0.0'
        const version = tag.replace(/^v/i, '')
        const rawAssets = Array.isArray(release.assets) ? release.assets : []

        const assets = rawAssets
          .filter(
            (asset) =>
              asset &&
              typeof asset.name === 'string' &&
              typeof asset.browser_download_url === 'string' &&
              asset.browser_download_url.startsWith(RELEASE_PREFIX),
          )
          .map((asset) => {
            const relPath = asset.browser_download_url.slice(RELEASE_PREFIX.length)
            return {
              name: asset.name,
              size: typeof asset.size === 'number' ? asset.size : 0,
              acceleratedUrl: `${reqUrl.origin}/releases/${relPath}`,
              githubUrl: asset.browser_download_url,
            }
          })

        return new Response(
          JSON.stringify(
            {
              tag,
              version,
              publishedAt: release.published_at || null,
              htmlUrl: release.html_url || `${RELEASE_PREFIX}latest`,
              assets,
            },
            null,
            2,
          ),
          {
            status: 200,
            headers: {
              'content-type': 'application/json; charset=utf-8',
              'cache-control': 'public, max-age=300',
              ...CORS_HEADERS,
            },
          },
        )
      }

      // 4. Release 资产流式代理：仅放行 /releases/download/<tag>/<file> 与 /releases/latest/download/<file>
      const isTaggedReleasePath = /^\/releases\/download\/[^/]+\/[^/]+$/.test(pathname)
      const isLatestReleasePath = /^\/releases\/latest\/download\/[^/]+$/.test(pathname)

      if (!isTaggedReleasePath && !isLatestReleasePath) {
        return new Response('Not Found', { status: 404, headers: CORS_HEADERS })
      }

      const targetUrl = `https://github.com/${GITHUB_OWNER}/${GITHUB_REPO}${pathname}`
      const proxyHeaders = new Headers({ 'user-agent': USER_AGENT })
      const rangeHeader = request.headers.get('range')
      if (rangeHeader) {
        proxyHeaders.set('range', rangeHeader)
      }

      const upstreamResp = await fetch(targetUrl, {
        method: request.method,
        redirect: 'follow',
        headers: proxyHeaders,
      })

      const respHeaders = new Headers()
      for (const h of [
        'content-type',
        'content-length',
        'content-range',
        'accept-ranges',
        'content-disposition',
        'etag',
        'last-modified',
      ]) {
        const v = upstreamResp.headers.get(h)
        if (v) respHeaders.set(h, v)
      }

      // 固定 tag 资产不可变可长缓存 1 天；latest 浮动路径仅短缓存 5 分钟，避免发版后下到旧包
      respHeaders.set(
        'cache-control',
        isTaggedReleasePath ? 'public, max-age=86400, immutable' : 'public, max-age=300',
      )
      respHeaders.set('access-control-allow-origin', '*')

      return new Response(upstreamResp.body, {
        status: upstreamResp.status,
        headers: respHeaders,
      })
    } catch (err) {
      const isTimeout = err && err.name === 'TimeoutError'
      return new Response(isTimeout ? 'Gateway Timeout' : 'Bad Gateway', {
        status: isTimeout ? 504 : 502,
        headers: CORS_HEADERS,
      })
    }
  },
}
