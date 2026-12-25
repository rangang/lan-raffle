import { useEffect, useMemo, useRef, useState } from 'react'
import * as THREE from 'three'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

const MAX_VISIBLE_SLOTS = 240
const SPHERE_RADIUS = 185
const MAX_FRAME_DELTA_SEC = 0.05
const IDLE_ROTATION_RAD_PER_SEC = 0.72
const SPOTLIGHT_ROTATION_RAD_PER_SEC = 0.12

interface Sphere3dCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
}

interface SpriteCacheEntry {
  signature: string
  texture: THREE.CanvasTexture
  material: THREE.SpriteMaterial
  sprite: THREE.Sprite
}

/**
 * 绘制离线 Canvas 名牌贴图供 Three.js Sprite 实例使用
 * @param label 主名称
 * @param subLabel 编号或分组
 * @returns Three.js 纹理对象
 */
function buildBadgeTexture(label: string, subLabel: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 112
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = 'rgba(30, 40, 70, 0.92)'
    ctx.strokeStyle = '#f5b942'
    ctx.lineWidth = 4
    ctx.strokeRect(4, 4, 248, 104)
    ctx.fillRect(6, 6, 244, 100)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 30px sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText(label.slice(0, 8), 128, 52)
    ctx.fillStyle = '#f5b942'
    ctx.font = '20px sans-serif'
    ctx.fillText(subLabel.slice(0, 12), 128, 86)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

/**
 * 千人级 3D 星球抽奖舞台：
 * 当入池人数超过 240 人时自动启用虚拟槽位采样，后台仍由服务端对全量 1000 人执行真随机抽取，确保核显本稳锁 60FPS
 * @param props 参与者脱敏列表与最新定格中奖列表
 * @returns 3D 星球与开奖特写层
 */
export function Sphere3dCanvas({ participants, spotlightWinners }: Sphere3dCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  const groupRef = useRef<THREE.Group | null>(null)
  const cacheRef = useRef<Map<string, SpriteCacheEntry>>(new Map())
  const [webglFailed, setWebglFailed] = useState<boolean>(false)
  // NOTE: 使用 Ref 在动画循环中动态切换转速，避免开奖特写显隐触发任何场景重建
  const hasSpotlightRef = useRef<boolean>(spotlightWinners.length > 0)

  useEffect(() => {
    hasSpotlightRef.current = spotlightWinners.length > 0
  }, [spotlightWinners.length])

  const visibleSlice = useMemo(() => {
    if (participants.length <= MAX_VISIBLE_SLOTS) {
      return participants
    }
    const step = participants.length / MAX_VISIBLE_SLOTS
    return Array.from({ length: MAX_VISIBLE_SLOTS }, (_, i) => participants[Math.floor(i * step)])
  }, [participants])

  // NOTE: WebGLRenderer 与动画主循环仅在挂载时初始化一次，避免名单增量入池时销毁上下文与重置星球旋转角度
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
    const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 1000)
    camera.position.z = 420

    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)
    groupRef.current = group

    let contextLost = false
    const handleContextLost = (event: Event) => {
      event.preventDefault()
      contextLost = true
    }
    const handleContextRestored = () => {
      contextLost = false
    }
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost)
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored)

    let frameId = 0
    let lastTime = performance.now()
    const animate = (now: number) => {
      frameId = window.requestAnimationFrame(animate)
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0), MAX_FRAME_DELTA_SEC)
      lastTime = now
      if (contextLost) return

      const speed = hasSpotlightRef.current
        ? SPOTLIGHT_ROTATION_RAD_PER_SEC
        : IDLE_ROTATION_RAD_PER_SEC
      group.rotation.y += speed * dt
      group.rotation.x = Math.sin(now * 0.0005) * 0.12
      renderer.render(scene, camera)
    }
    frameId = window.requestAnimationFrame(animate)

    const handleResize = () => {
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
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost)
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored)

      cacheRef.current.forEach((entry) => {
        group.remove(entry.sprite)
        entry.texture.dispose()
        entry.material.dispose()
      })
      cacheRef.current.clear()
      groupRef.current = null

      renderer.dispose()
      renderer.forceContextLoss()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [])

  // NOTE: 仅增量复用与更新 Sprite 槽位并重排斐波那契球面坐标，不重建 WebGLRenderer
  useEffect(() => {
    const group = groupRef.current
    if (!group || webglFailed) return

    const cache = cacheRef.current
    const targetSlots =
      visibleSlice.length > 0
        ? visibleSlice.map((person) => ({
            key: String(person.id),
            label: person.display_name,
            subLabel: `${person.lucky_number} · ${person.group_name}`,
          }))
        : [{ key: '__placeholder__', label: '虚位以待', subLabel: '扫码加入奖池' }]

    const activeKeys = new Set(targetSlots.map((slot) => slot.key))
    cache.forEach((entry, key) => {
      if (!activeKeys.has(key)) {
        group.remove(entry.sprite)
        entry.texture.dispose()
        entry.material.dispose()
        cache.delete(key)
      }
    })

    const count = targetSlots.length
    for (let i = 0; i < count; i += 1) {
      const slot = targetSlots[i]
      const signature = `${slot.label}|${slot.subLabel}`
      let entry = cache.get(slot.key)

      if (!entry) {
        const texture = buildBadgeTexture(slot.label, slot.subLabel)
        const material = new THREE.SpriteMaterial({ map: texture })
        const sprite = new THREE.Sprite(material)
        sprite.scale.set(44, 20, 1)
        group.add(sprite)
        entry = { signature, texture, material, sprite }
        cache.set(slot.key, entry)
      } else if (entry.signature !== signature) {
        const nextTexture = buildBadgeTexture(slot.label, slot.subLabel)
        entry.texture.dispose()
        entry.texture = nextTexture
        entry.material.map = nextTexture
        entry.material.needsUpdate = true
        entry.signature = signature
      }

      // NOTE: 斐波那契球面均匀分布算法
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i
      entry.sprite.position.set(
        SPHERE_RADIUS * Math.sin(phi) * Math.cos(theta),
        SPHERE_RADIUS * Math.sin(phi) * Math.sin(theta),
        SPHERE_RADIUS * Math.cos(phi),
      )
    }
  }, [visibleSlice, webglFailed])

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 84px)' }}>
      {webglFailed ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 22,
            color: 'var(--accent-gold)',
            padding: 32,
            textAlign: 'center',
          }}
        >
          当前设备暂不支持 WebGL 3D 渲染，请点击右上角「切换 3D星球 / 大转盘」使用 2D 幸运大转盘
        </div>
      ) : (
        <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
      )}
      {spotlightWinners.length > 0 && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(11, 16, 32, 0.72)',
            padding: 32,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 20,
              justifyContent: 'center',
              maxWidth: 1100,
            }}
          >
            {spotlightWinners.map((win) => (
              <div
                key={win.win_record_id}
                className="breathing-badge"
                style={{
                  minWidth: 260,
                  padding: '24px 30px',
                  borderRadius: 20,
                  background: 'linear-gradient(145deg, #422006, #1e2846)',
                  border: '3px solid var(--accent-gold)',
                  textAlign: 'center',
                }}
              >
                <div style={{ color: 'var(--accent-gold)', fontSize: 18, fontWeight: 700 }}>
                  {win.prize_name} · {win.reward_desc}
                </div>
                <div style={{ fontSize: 38, fontWeight: 900, margin: '10px 0' }}>
                  {win.display_name}
                </div>
                <div style={{ fontSize: 16, color: 'var(--text-muted)' }}>
                  {win.lucky_number} | {win.group_name} {win.masked_identifier}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
