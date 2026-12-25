import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'

const MAX_VISIBLE_SLOTS = 240

interface Sphere3dCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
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
  return new THREE.CanvasTexture(canvas)
}

/**
 * 千人级 3D 星球抽奖舞台：
 * 当入池人数超过 240 人时自动启用虚拟槽位采样，后台仍由服务端对全量 1000 人执行真随机抽取，确保核显本稳锁 60FPS
 * @param props 参与者脱敏列表与最新定格中奖列表
 * @returns 3D 星球与开奖特写层
 */
export function Sphere3dCanvas({ participants, spotlightWinners }: Sphere3dCanvasProps) {
  const mountRef = useRef<HTMLDivElement | null>(null)
  // NOTE: 使用 Ref 在动画循环中动态切换转速，避免开奖特写显隐触发整个 WebGL 场景重建闪烁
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

  useEffect(() => {
    const container = mountRef.current
    if (!container) return undefined

    const width = container.clientWidth || window.innerWidth
    const height = container.clientHeight || window.innerHeight
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(55, width / height, 0.1, 1000)
    camera.position.z = 420

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)

    const textures: THREE.CanvasTexture[] = []
    const materials: THREE.SpriteMaterial[] = []
    const count = Math.max(1, visibleSlice.length)
    const radius = 185

    for (let i = 0; i < count; i += 1) {
      const person = visibleSlice[i]
      const tex = person
        ? buildBadgeTexture(person.display_name, `${person.lucky_number} · ${person.group_name}`)
        : buildBadgeTexture('虚位以待', '扫码加入奖池')
      textures.push(tex)
      const mat = new THREE.SpriteMaterial({ map: tex })
      materials.push(mat)
      const sprite = new THREE.Sprite(mat)

      // NOTE: 斐波那契球面均匀分布算法
      const phi = Math.acos(1 - (2 * (i + 0.5)) / count)
      const theta = Math.PI * (1 + Math.sqrt(5)) * i
      sprite.position.set(
        radius * Math.sin(phi) * Math.cos(theta),
        radius * Math.sin(phi) * Math.sin(theta),
        radius * Math.cos(phi),
      )
      sprite.scale.set(44, 20, 1)
      group.add(sprite)
    }

    let frameId = 0
    const animate = () => {
      frameId = window.requestAnimationFrame(animate)
      group.rotation.y += hasSpotlightRef.current ? 0.002 : 0.012
      group.rotation.x = Math.sin(Date.now() * 0.0005) * 0.12
      renderer.render(scene, camera)
    }
    animate()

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
      textures.forEach((t) => t.dispose())
      materials.forEach((m) => m.dispose())
      renderer.dispose()
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [visibleSlice])

  return (
    <div style={{ position: 'relative', width: '100%', height: 'calc(100vh - 96px)' }}>
      <div ref={mountRef} style={{ width: '100%', height: '100%' }} />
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
