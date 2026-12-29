import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { describe, expect, it } from 'vitest'
import {
  ACCELERATED_MANIFEST_URL,
  compareSemver,
  normalizeVersion,
  RELEASES_URL,
} from '../hooks/use-app-updater'
import { computeJitterReconnectDelay } from '../hooks/use-lan-web-socket'

describe('useAppUpdater version helpers', () => {
  it('normalizes version strings and compares semver correctly', () => {
    expect(RELEASES_URL).toBe('https://github.com/rangang/lan-raffle/releases')
    expect(ACCELERATED_MANIFEST_URL).toBe('https://dl-raffle.ggbbx.cn/latest.json')
    expect(normalizeVersion('v1.2.3')).toBe('1.2.3')
    expect(normalizeVersion('  V2.0.0-beta.1  ')).toBe('2.0.0-beta.1')
    expect(compareSemver('1.1.0', '1.0.9')).toBeGreaterThan(0)
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0)
    expect(compareSemver('1.0.0-beta.1', '1.0.0')).toBeLessThan(0)
    expect(compareSemver('1.0.0', '1.0.1')).toBeLessThan(0)
  })
})

describe('useLanWebSocket jitter backoff', () => {
  it('adds 500ms~2500ms jitter to prevent 1000-client reconnect thundering herd', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const delay = computeJitterReconnectDelay(attempt)
      expect(delay).toBeGreaterThanOrEqual(500)
      expect(delay).toBeLessThanOrEqual(8500)
    }
  })
})

describe('Mobile H5 bundle budget (< 120KB Gzip & zero Three.js/GSAP leak)', () => {
  it('isolates stage-three-vendor and stage-motion-vendor away from mobile entry chunks', () => {
    const distDir = path.resolve(__dirname, '../../dist')
    const assetsDir = path.join(distDir, 'assets')
    if (!fs.existsSync(assetsDir)) {
      return
    }

    // 确认入口 HTML 未预加载或引入 Three.js 与 GSAP 独立包
    const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf-8')
    expect(indexHtml).not.toContain('stage-three-vendor')
    expect(indexHtml).not.toContain('stage-motion-vendor')

    const files = fs.readdirSync(assetsDir)
    const threeVendorChunks = files.filter(
      (f) => f.endsWith('.js') && f.includes('stage-three-vendor'),
    )
    expect(threeVendorChunks.length).toBeGreaterThan(0)

    const motionVendorChunks = files.filter(
      (f) => f.endsWith('.js') && f.includes('stage-motion-vendor'),
    )
    expect(motionVendorChunks.length).toBeGreaterThan(0)

    const mobileChunks = files.filter(
      (f) => f.endsWith('.js') && !f.includes('stage') && !f.includes('console'),
    )
    expect(mobileChunks.length).toBeGreaterThan(0)

    let totalGzipBytes = 0
    for (const file of mobileChunks) {
      const raw = fs.readFileSync(path.join(assetsDir, file))
      const text = raw.toString('utf-8')
      if (file.startsWith('index-')) {
        // NOTE: Vite 6 路由入口的 __vite__mapDeps 包含全局懒加载路由映射表，
        // 校验入口绝不静态 import Three.js / GSAP，且 mobile-page 的懒加载预取依赖索引不含大屏动效包
        expect(text).not.toMatch(/\bfrom\s*["'][^"']*stage-three-vendor/)
        expect(text).not.toMatch(/\bfrom\s*["'][^"']*stage-motion-vendor/)
        const depsMatch = text.match(/m\.f=\[([^\]]+)\]/)
        const mobileDepsMatch = text.match(
          /import\(["']\.\/mobile-page-[^"']+["']\),\s*__vite__mapDeps\(\[([0-9,\s]+)\]\)/,
        )
        if (depsMatch && mobileDepsMatch) {
          const allDeps = JSON.parse(`[${depsMatch[1]}]`) as string[]
          const mobileDepIndices = mobileDepsMatch[1]
            .split(',')
            .map((n) => Number(n.trim()))
          const mobileResolvedDeps = mobileDepIndices.map((idx) => allDeps[idx] || '')
          expect(mobileResolvedDeps.some((dep) => dep.includes('stage-three-vendor'))).toBe(false)
          expect(mobileResolvedDeps.some((dep) => dep.includes('stage-motion-vendor'))).toBe(false)
        }
      } else {
        expect(text).not.toContain('stage-three-vendor')
        expect(text).not.toContain('stage-motion-vendor')
      }
      totalGzipBytes += zlib.gzipSync(raw).byteLength
    }

    const totalGzipKb = (totalGzipBytes / 1024).toFixed(2)
    console.info(
      `[bundle-budget] mobileChunks=${mobileChunks.join(', ')} | totalGzip=${totalGzipKb} KB (${totalGzipBytes} B)`,
    )
    expect(totalGzipBytes).toBeLessThan(120 * 1024)
  })
})
