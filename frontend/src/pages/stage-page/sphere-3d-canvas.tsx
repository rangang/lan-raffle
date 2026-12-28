import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import * as THREE from 'three'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'
import {
  type CanvasThemePalette,
  resolveCanvasThemePalette,
  type ThemeSkin,
} from '../../utils/theme-skin'

const MAX_VISIBLE_SLOTS = 240
const MAX_DELTA_SECONDS = 0.05
const NORMAL_RAD_PER_SEC = 0.55
const SPOTLIGHT_RAD_PER_SEC = 0.14

interface Sphere3dCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
  themeSkin?: ThemeSkin
  customPrimaryColor?: string | null
  onDismissSpotlight?: () => void
}

interface CachedSpriteEntry {
  signature: string
  texture: THREE.CanvasTexture
  material: THREE.SpriteMaterial
  sprite: THREE.Sprite
}

/**
 * 绘制自适应皮肤与自定义主题色的名牌贴图供 Three.js Sprite 复用
 * @param label 主名称
 * @param subLabel 编号与分组
 * @param boosted 是否拥有双倍权重高光
 * @param palette 当前皮肤与主题色调色板
 * @returns Three.js 纹理对象
 */
function buildBadgeTexture(
  label: string,
  subLabel: string,
  boosted: boolean,
  palette: CanvasThemePalette,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 280
  canvas.height = 116
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 280, 116)
    grad.addColorStop(0, boosted ? palette.surfaceHighest : palette.surfaceContainer)
    grad.addColorStop(1, palette.surface)

    ctx.fillStyle = grad
    ctx.strokeStyle = boosted ? palette.accentGold : palette.primary
    ctx.lineWidth = boosted ? 3 : 2
    ctx.beginPath()
    ctx.roundRect(4, 4, 272, 108, 14)
    ctx.fill()
    ctx.globalAlpha = boosted ? 0.96 : 0.62
    ctx.stroke()
    ctx.globalAlpha = 1

    ctx.fillStyle = palette.onSurface
    ctx.font = '600 30px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(label.slice(0, 8), 140, 54)

    ctx.fillStyle = boosted ? palette.accentGold : palette.primary
    ctx.font = '500 18px ui-monospace, SFMono-Regular, monospace'
    ctx.fillText(subLabel.slice(0, 16), 140, 88)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * 释放缓存条目持有的纹理与材质显存
 * @param entry 缓存条目
 */
function disposeSpriteEntry(entry: CachedSpriteEntry): void {
  entry.texture.dispose()
  entry.material.dispose()
}

/**
 * 绛红丝绒 3D 星河球体抽奖舞台：
 * - 单次挂载复用 WebGLRenderer（零上下文耗尽风险）
 * - 超 240 人自动启用虚拟槽位采样，后台全量真随机，核显稳锁 60FPS
 * - 开奖瞬间由 GSAP 驱动镜头推近、丝绒中奖铭牌错峰弹性入场与玫瑰香槟金粒子礼花绽放
 * @param props 参与者脱敏列表与最新定格中奖列表
 * @returns 3D 星河舞台与电影级开奖仪式层
 */
export function Sphere3dCanvas({
  participants,
  spotlightWinners,
  themeSkin,
  customPrimaryColor,
  onDismissSpotlight,
}: Sphere3dCanvasProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const mountRef = useRef<HTMLDivElement | null>(null)
  const confettiRef = useRef<HTMLCanvasElement | null>(null)
  const overlayRef = useRef<HTMLDivElement | null>(null)
  const groupRef = useRef<THREE.Group | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const cacheRef = useRef<Map<string, CachedSpriteEntry>>(new Map())
  const hasSpotlightRef = useRef<boolean>(spotlightWinners.length > 0)
  const [webglFailed, setWebglFailed] = useState<boolean>(false)
  const [themePalette, setThemePalette] = useState<CanvasThemePalette>(() =>
    resolveCanvasThemePalette(),
  )

  // NOTE: 皮肤或自定义主题色变化时刷新计算色调色板，驱动 3D 铭牌、双轨星环与礼花同步换肤
  useEffect(() => {
    setThemePalette(resolveCanvasThemePalette(rootRef.current))
  }, [themeSkin, customPrimaryColor])

  useEffect(() => {
    hasSpotlightRef.current = spotlightWinners.length > 0
    if (!cameraRef.current) return undefined
    // NOTE: 开奖瞬间由 GSAP 平滑推进镜头增强舞台沉浸感，收起或卸载时销毁 tween 防泄漏
    const cameraTween = gsap.to(cameraRef.current.position, {
      z: spotlightWinners.length > 0 ? 336 : 420,
      duration: 0.8,
      ease: 'power3.out',
    })
    return () => {
      cameraTween.kill()
    }
  }, [spotlightWinners.length])

  // NOTE: 中奖铭牌 GSAP 错峰弹性入场 + 主题色礼花粒子绽放（全部 tween 与 RAF 在 cleanup 中严格销毁）
  useEffect(() => {
    if (spotlightWinners.length === 0) return undefined

    let cardsTween: gsap.core.Tween | null = null
    const overlayEl = overlayRef.current
    if (overlayEl) {
      const cards = overlayEl.querySelectorAll('.winner-plaque-card')
      if (cards.length > 0) {
        cardsTween = gsap.fromTo(
          cards,
          { opacity: 0, y: 36, scale: 0.88 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.65,
            stagger: 0.1,
            ease: 'back.out(1.4)',
          },
        )
      }
    }

    const canvas = confettiRef.current
    const ctx = canvas?.getContext('2d') ?? null
    let rafId = 0

    if (canvas && ctx) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = canvas.clientWidth || window.innerWidth
      const height = canvas.clientHeight || window.innerHeight
      canvas.width = width * dpr
      canvas.height = height * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)

      const palette = [
        themePalette.primary,
        themePalette.accentGold,
        themePalette.onSurface,
        themePalette.danger,
      ]
      const sparks = Array.from({ length: 76 }, () => {
        const angle = Math.random() * Math.PI * 2
        const speed = 2.2 + Math.random() * 6.5
        return {
          x: width / 2,
          y: height * 0.44,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 2.6,
          size: 2.5 + Math.random() * 4.5,
          color: palette[Math.floor(Math.random() * palette.length)],
          alpha: 1,
        }
      })

      const tickConfetti = () => {
        ctx.clearRect(0, 0, width, height)
        let alive = false
        for (const s of sparks) {
          s.x += s.vx
          s.y += s.vy
          s.vy += 0.12
          s.vx *= 0.985
          s.alpha -= 0.012
          if (s.alpha > 0.02) {
            alive = true
            ctx.save()
            ctx.globalAlpha = s.alpha
            ctx.fillStyle = s.color
            ctx.beginPath()
            ctx.arc(s.x, s.y, s.size, 0, Math.PI * 2)
            ctx.fill()
            ctx.restore()
          }
        }
        if (alive) {
          rafId = window.requestAnimationFrame(tickConfetti)
        }
      }
      rafId = window.requestAnimationFrame(tickConfetti)
    }

    return () => {
      cardsTween?.kill()
      if (rafId) {
        window.cancelAnimationFrame(rafId)
      }
    }
  }, [spotlightWinners, themePalette])

  const visibleSlice = useMemo(() => {
    if (participants.length <= MAX_VISIBLE_SLOTS) {
      return participants
    }
    const step = participants.length / MAX_VISIBLE_SLOTS
    return Array.from({ length: MAX_VISIBLE_SLOTS }, (_, i) => participants[Math.floor(i * step)])
  }, [participants])

  // NOTE: WebGLRenderer 仅在组件挂载时创建一次，彻底避免高峰扫码重建耗尽 WebGL 上下文
  useEffect(() => {
    const container = mountRef.current
    if (!container) return undefined

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setWebglFailed(true)
      return undefined
    }

    setWebglFailed(false)
    const width = container.clientWidth || window.innerWidth
    const height = container.clientHeight || window.innerHeight
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 1000)
    camera.position.z = 420
    cameraRef.current = camera

    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)
    groupRef.current = group

    const cache = cacheRef.current
    let contextLost = false
    let frameId = 0
    let lastTime = performance.now()

    const handleContextLost = (event: Event) => {
      event.preventDefault()
      contextLost = true
    }
    const handleContextRestored = () => {
      contextLost = false
      lastTime = performance.now()
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost, false)
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored, false)

    const animate = (now: number) => {
      frameId = window.requestAnimationFrame(animate)
      const dt = Math.min(MAX_DELTA_SECONDS, Math.max(0, (now - lastTime) / 1000))
      lastTime = now
      if (contextLost) return

      const speed = hasSpotlightRef.current ? SPOTLIGHT_RAD_PER_SEC : NORMAL_RAD_PER_SEC
      group.rotation.y += speed * dt
      group.rotation.x = Math.sin(now * 0.00045) * 0.11
      renderer.render(scene, camera)
    }
    frameId = window.requestAnimationFrame(animate)

    const handleResize = () => {
      if (!container) return
      const w = container.clientWidth || window.innerWidth
      const h = container.clientHeight || window.innerHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', handleResize)

    return () => {
      window.cancelAnimationFrame(frameId)
      window.removeEventListener('resize', handleResize)
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost, false)
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored, false)
      cache.forEach((entry) => {
        group.remove(entry.sprite)
        disposeSpriteEntry(entry)
      })
      cache.clear()
      groupRef.current = null
      cameraRef.current = null
      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [])

  // NOTE: 增量复用/更新 Sprite 与纹理缓存，星球持续平滑旋转不重置角度
  useEffect(() => {
    const group = groupRef.current
    if (!group || webglFailed) return

    const cache = cacheRef.current
    const items =
      visibleSlice.length > 0
        ? visibleSlice.map((person) => ({
            key: `p-${person.id}`,
            label: person.display_name,
            subLabel: `${person.lucky_number} · ${person.group_name}`,
            boosted: person.weight_bonus > 1,
          }))
        : [
            {
              key: 'placeholder-empty',
              label: '虚位以待',
              subLabel: '扫码加入盛典奖池',
              boosted: false,
            },
          ]

    const nextKeys = new Set(items.map((item) => item.key))
    cache.forEach((entry, key) => {
      if (!nextKeys.has(key)) {
        group.remove(entry.sprite)
        disposeSpriteEntry(entry)
        cache.delete(key)
      }
    })

    const paletteSig = `${themePalette.surface}|${themePalette.surfaceContainer}|${themePalette.surfaceHighest}|${themePalette.primary}|${themePalette.accentGold}|${themePalette.onSurface}`
    const count = items.length
    const radius = 186
    for (let i = 0; i < count; i += 1) {
      const item = items[i]
      const signature = `${item.label}|${item.subLabel}|${item.boosted ? '2' : '1'}|${paletteSig}`
      let entry = cache.get(item.key)

      if (!entry) {
        const texture = buildBadgeTexture(item.label, item.subLabel, item.boosted, themePalette)
        const material = new THREE.SpriteMaterial({ map: texture })
        const sprite = new THREE.Sprite(material)
        sprite.scale.set(48, 20, 1)
        group.add(sprite)
        entry = { signature, texture, material, sprite }
        cache.set(item.key, entry)
      } else if (entry.signature !== signature) {
        const nextTexture = buildBadgeTexture(item.label, item.subLabel, item.boosted, themePalette)
        entry.material.map = nextTexture
        entry.material.needsUpdate = true
        entry.texture.dispose()
        entry.texture = nextTexture
        entry.signature = signature
      }

      const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i
      entry.sprite.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
      )
    }
  }, [visibleSlice, webglFailed, themePalette])

  return (
    <div ref={rootRef} style={{ position: 'relative', width: '100%', height: 'calc(100vh - 82px)' }}>
      {/* 双轨星环与球心柔光（随三套皮肤与自定义主题色动态变色） */}
      <div
        className="sphere-core-glow"
        style={{
          position: 'absolute',
          left: '50%',
          top: '48%',
          transform: 'translate(-50%, -50%)',
          width: 340,
          height: 340,
          borderRadius: '50%',
          border: '1px solid var(--border-subtle)',
          pointerEvents: 'none',
        }}
      />
      <svg
        viewBox="0 0 880 460"
        fill="none"
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          top: '48%',
          transform: 'translate(-50%, -50%)',
          width: 'min(92vw, 940px)',
          height: 'auto',
          pointerEvents: 'none',
          opacity: 0.78,
        }}
      >
        <defs>
          <linearGradient id="roseOrbit1" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={themePalette.primary} stopOpacity="0.72" />
            <stop offset="50%" stopColor={themePalette.primary} stopOpacity="0.16" />
            <stop offset="100%" stopColor={themePalette.accentGold} stopOpacity="0.58" />
          </linearGradient>
          <linearGradient id="roseOrbit2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={themePalette.accentGold} stopOpacity="0.52" />
            <stop offset="50%" stopColor={themePalette.primary} stopOpacity="0.08" />
            <stop offset="100%" stopColor={themePalette.primary} stopOpacity="0.48" />
          </linearGradient>
        </defs>
        <ellipse
          cx="440"
          cy="230"
          rx="348"
          ry="126"
          transform="rotate(-14 440 230)"
          stroke="url(#roseOrbit1)"
          strokeWidth="1.25"
        />
        <ellipse
          cx="440"
          cy="230"
          rx="314"
          ry="112"
          transform="rotate(18 440 230)"
          stroke="url(#roseOrbit2)"
          strokeWidth="1"
          strokeDasharray="6 6"
        />
        <circle cx="152" cy="148" r="3" fill={themePalette.primary} fillOpacity="0.85" />
        <circle cx="742" cy="296" r="3.5" fill={themePalette.accentGold} fillOpacity="0.85" />
        <circle cx="668" cy="118" r="2" fill={themePalette.accentGold} fillOpacity="0.65" />
        <circle cx="218" cy="340" r="2.5" fill={themePalette.primary} fillOpacity="0.65" />
      </svg>

      {webglFailed ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--on-surface-variant)',
            fontSize: 18,
          }}
        >
          当前环境暂不支持 WebGL 3D 渲染，请点击底部切换至「幸运大转盘」模式。
        </div>
      ) : (
        <div ref={mountRef} style={{ position: 'relative', zIndex: 2, width: '100%', height: '100%' }} />
      )}

      {/* 电影级丝绒中奖仪式浮层 */}
      {spotlightWinners.length > 0 && (
        <div
          ref={overlayRef}
          style={{
            position: 'absolute',
            inset: 0,
            zIndex: 24,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background:
              'radial-gradient(circle at 50% 42%, var(--surface-glass) 0%, var(--surface-glass-deep) 72%)',
            backdropFilter: 'blur(14px)',
            padding: 32,
          }}
        >
          <canvas
            ref={confettiRef}
            style={{
              position: 'absolute',
              inset: 0,
              width: '100%',
              height: '100%',
              pointerEvents: 'none',
            }}
          />

          <div
            className="mono"
            style={{
              position: 'relative',
              zIndex: 2,
              fontSize: 12,
              letterSpacing: 4,
              color: 'var(--primary)',
              marginBottom: 8,
            }}
          >
            CONGRATULATIONS · SYSTEM RANDOM VERIFIED
          </div>
          {spotlightWinners[0]?.prize_image_url && (
            <img
              src={spotlightWinners[0].prize_image_url}
              alt={spotlightWinners[0].prize_name}
              style={{
                position: 'relative',
                zIndex: 2,
                maxHeight: 120,
                maxWidth: 260,
                borderRadius: 14,
                objectFit: 'contain',
                border: '1.5px solid var(--border-subtle)',
                boxShadow: '0 8px 28px color-mix(in srgb, var(--primary) 24%, transparent)',
                background: 'var(--surface-glass-deep)',
                marginBottom: 14,
              }}
            />
          )}
          <h2
            className="champagne-text"
            style={{
              position: 'relative',
              zIndex: 2,
              fontSize: 38,
              fontWeight: 800,
              letterSpacing: 2,
              marginBottom: 28,
            }}
          >
            {spotlightWinners[0]?.prize_name}
            {spotlightWinners[0]?.reward_desc ? ` · ${spotlightWinners[0].reward_desc}` : ''}
          </h2>

          <div
            style={{
              position: 'relative',
              zIndex: 2,
              display: 'flex',
              flexWrap: 'wrap',
              gap: spotlightWinners.length > 8 ? 14 : 22,
              justifyContent: 'center',
              alignContent: 'flex-start',
              maxWidth: 1120,
              maxHeight: '72vh',
              overflowY: 'auto',
              padding: '6px 12px',
              marginBottom: 24,
            }}
          >
            {spotlightWinners.map((win) => (
              <div
                key={win.win_record_id}
                className="winner-plaque-card velvet-rim-card"
                style={{
                  minWidth: spotlightWinners.length > 8 ? 208 : 268,
                  padding: spotlightWinners.length > 8 ? '18px 20px' : '28px 30px',
                  borderRadius: 20,
                  textAlign: 'center',
                  borderColor: 'var(--border-subtle)',
                }}
              >
                <div
                  className="mono"
                  style={{
                    display: 'inline-block',
                    padding: '3px 12px',
                    borderRadius: 999,
                    background: 'var(--secondary-container)',
                    color: 'var(--on-secondary-container)',
                    fontSize: 12,
                    marginBottom: 10,
                  }}
                >
                  {win.lucky_number}
                </div>
                <div
                  style={{
                    fontSize: spotlightWinners.length > 8 ? 26 : 36,
                    fontWeight: 800,
                    marginBottom: 6,
                    letterSpacing: 1,
                  }}
                >
                  {win.display_name}
                </div>
                <div style={{ fontSize: 14, color: 'var(--on-surface-variant)' }}>
                  {win.group_name} {win.masked_identifier ? `· ${win.masked_identifier}` : ''}
                </div>
              </div>
            ))}
          </div>

          <div
            style={{
              position: 'relative',
              zIndex: 2,
              fontSize: 13,
              color: 'var(--on-surface-variant)',
              marginBottom: 18,
            }}
          >
            已向中奖者手机端实时单播 6 位动态防伪核销码（大屏自动脱敏防代领）
          </div>

          {onDismissSpotlight && (
            <button
              type="button"
              onClick={onDismissSpotlight}
              className="btn btn-secondary"
              style={{ position: 'relative', zIndex: 2, borderRadius: 999, padding: '10px 26px' }}
            >
              返回星河主舞台
            </button>
          )}
        </div>
      )}
    </div>
  )
}
