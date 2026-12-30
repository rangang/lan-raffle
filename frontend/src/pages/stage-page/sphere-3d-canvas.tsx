import { useEffect, useMemo, useRef, useState } from 'react'
import gsap from 'gsap'
import * as THREE from 'three'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { ParticipantPublic, WinnerPublic } from '../../types/domain'
import {
  drawCircularAvatarOnCanvas,
  getCachedAvatarImage,
  loadAvatarImage,
} from '../../utils/avatar'
import {
  type CanvasThemePalette,
  resolveCanvasThemePalette,
  type ThemeSkin,
} from '../../utils/theme-skin'
import { WinnerRevealOverlay } from './winner-reveal-overlay'

const MAX_VISIBLE_SLOTS = 240
const MAX_DELTA_SECONDS = 0.05
const IDLE_RAD_PER_SEC = 0.14
const PEAK_SPIN_RAD_PER_SEC = 2.35
const IDLE_TILT_AMP = 0.07
const IDLE_TILT_FREQ = 0.0002
const IDLE_CAMERA_Z = 420
const MIN_CAMERA_Z = 175
const MAX_CAMERA_Z = 620
const REVEAL_CAMERA_Z = 324
const BASE_SPRITE_W = 54
const BASE_SPRITE_H = 22
const HOVER_SPRITE_W = 72
const HOVER_SPRITE_H = 29
const MAX_PITCH_RAD = 1.15
const DRAG_THRESHOLD_PX = 4

export const SPHERE_DRAW_DURATION_SEC = 5.2

export type Stage3dFormation = 'sphere_3d' | 'helix_3d' | 'grid_3d'
type SphereDrawPhase = 'idle' | 'spinning' | 'revealed'

interface Sphere3dCanvasProps {
  participants: ParticipantPublic[]
  spotlightWinners: WinnerPublic[]
  formation?: Stage3dFormation
  themeSkin?: ThemeSkin
  customPrimaryColor?: string | null
  onReveal?: () => void
}

interface SlotDisplayMeta {
  key: string
  label: string
  subLabel: string
  seed: string
  avatarUrl?: string | null
  boosted: boolean
}

interface CachedSpriteEntry {
  signature: string
  meta: SlotDisplayMeta
  texture: THREE.CanvasTexture
  material: THREE.SpriteMaterial
  sprite: THREE.Sprite
}

interface ClickSparkParticle {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  color: string
  alpha: number
}

interface ClickRipple {
  x: number
  y: number
  radius: number
  maxRadius: number
  color: string
  alpha: number
}

/**
 * 计算不同 3D 阵型下第 index 个名牌的目标三维坐标
 * @param formation 当前 3D 阵型（星河球体 / DNA 双螺旋 / 量子立方矩阵）
 * @param index 节点索引
 * @param count 节点总数
 * @returns 三维空间坐标 (x, y, z)
 */
function computeFormationPosition(
  formation: Stage3dFormation,
  index: number,
  count: number,
): [number, number, number] {
  const safeCount = Math.max(1, count)

  if (formation === 'helix_3d') {
    // NOTE: DNA 双螺旋星塔：偶/奇节点分属两条相位差 π 的螺旋链，纵向均匀铺展，极具科幻盛典感
    const strand = index % 2
    const step = Math.floor(index / 2)
    const pairs = Math.max(1, Math.ceil(safeCount / 2))
    const turns = Math.max(2.4, Math.min(5.2, pairs / 10))
    const t = pairs <= 1 ? 0.5 : step / (pairs - 1)
    const theta = t * turns * Math.PI * 2 + strand * Math.PI
    const radius = 162 + Math.sin(t * Math.PI) * 20
    const heightSpan = Math.min(340, Math.max(180, pairs * 11))
    const y = (0.5 - t) * heightSpan
    return [radius * Math.cos(theta), y, radius * Math.sin(theta)]
  }

  if (formation === 'grid_3d') {
    // NOTE: 3D 量子矩阵：按近似立方体分层排布，保持视觉纵深与疏密均衡
    const cols = Math.max(2, Math.min(7, Math.ceil(Math.cbrt(safeCount) * 1.25)))
    const rows = Math.max(2, Math.min(6, Math.ceil(Math.cbrt(safeCount))))
    const perLayer = cols * rows
    const layers = Math.max(1, Math.ceil(safeCount / perLayer))
    const layer = Math.floor(index / perLayer)
    const rem = index % perLayer
    const row = Math.floor(rem / cols)
    const col = rem % cols

    const spacingX = 64
    const spacingY = 44
    const spacingZ = 68
    const x = (col - (cols - 1) / 2) * spacingX
    const y = ((rows - 1) / 2 - row) * spacingY
    const z = (layer - (layers - 1) / 2) * spacingZ
    return [x, y, z]
  }

  // 默认：3D 星河球体（斐波那契球面均匀分布）
  const radius = 186
  const phi = Math.acos(1 - (2 * (index + 0.5)) / safeCount)
  const theta = Math.PI * (1 + Math.sqrt(5)) * index
  return [
    radius * Math.sin(phi) * Math.cos(theta),
    radius * Math.sin(phi) * Math.sin(theta),
    radius * Math.cos(phi),
  ]
}

/**
 * 绘制自适应皮肤、自定义主题色与圆形头像的 3D 名牌贴图供 Three.js Sprite 复用
 * @param label 主名称
 * @param subLabel 编号与分组
 * @param seed 默认头像哈希种子
 * @param avatarImage 已加载的头像图片（无头像或加载中为 null，自动绘制高质感默认头像）
 * @param boosted 是否拥有双倍权重高光
 * @param palette 当前皮肤与主题色调色板
 * @returns Three.js 纹理对象
 */
function buildBadgeTexture(
  label: string,
  subLabel: string,
  seed: string,
  avatarImage: HTMLImageElement | null,
  boosted: boolean,
  palette: CanvasThemePalette,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 336
  canvas.height = 136
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 336, 136)
    grad.addColorStop(0, boosted ? palette.surfaceHighest : palette.surfaceContainer)
    grad.addColorStop(1, palette.surface)

    ctx.fillStyle = grad
    ctx.strokeStyle = boosted ? palette.accentGold : palette.primary
    ctx.lineWidth = boosted ? 3.2 : 2.2
    ctx.beginPath()
    ctx.roundRect(5, 5, 326, 126, 20)
    ctx.fill()
    ctx.globalAlpha = boosted ? 0.96 : 0.72
    ctx.stroke()
    ctx.globalAlpha = 1

    // 左侧圆形发光头像（有头像画照片，无头像自动画渐变首字默认头像）
    drawCircularAvatarOnCanvas(ctx, 68, 68, 44, {
      displayName: label,
      seed,
      image: avatarImage,
      ringColor: boosted ? palette.accentGold : palette.primary,
      ringWidth: boosted ? 3.5 : 2.5,
    })

    // 右侧姓名与编号分组信息
    ctx.fillStyle = palette.onSurface
    ctx.font = '700 30px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(label.slice(0, 7), 126, 62, 192)

    ctx.fillStyle = boosted ? palette.accentGold : palette.primary
    ctx.font = '500 18px ui-monospace, SFMono-Regular, monospace'
    ctx.fillText(subLabel.slice(0, 15), 126, 98, 192)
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
 * 多阵型 3D 互动抽奖舞台（支持 3D 星河 / 3D 双螺旋 / 3D 量子矩阵）：
 * - 单次挂载复用 WebGLRenderer（切换 3D 阵型时通过 GSAP 原地丝滑变形，零上下文耗尽风险）
 * - 待机状态支持完整鼠标交互：左键拖拽惯性旋转、滚轮自由缩放、悬停名牌高亮预览、点击绽放星光涟漪、双击一键复位
 * - 超 240 人自动启用虚拟槽位采样，后台全量真随机，核显稳锁 60FPS
 * - 开奖瞬间自动接管镜头，GSAP 驱动加速巡航、Hermite 曲线精准锁定中奖名牌与礼花揭晓
 * @param props 参与者列表、中奖定格列表、3D 阵型与主题配置
 * @returns 3D 交互舞台与电影级开奖仪式层
 */
export function Sphere3dCanvas({
  participants,
  spotlightWinners,
  formation = 'sphere_3d',
  themeSkin,
  customPrimaryColor,
  onReveal,
}: Sphere3dCanvasProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const mountRef = useRef<HTMLDivElement | null>(null)
  const fxCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const groupRef = useRef<THREE.Group | null>(null)
  const starfieldRef = useRef<THREE.Points | null>(null)
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null)
  const cacheRef = useRef<Map<string, CachedSpriteEntry>>(new Map())
  const participantsRef = useRef<ParticipantPublic[]>(participants)
  const spotlightWinnersRef = useRef<WinnerPublic[]>(spotlightWinners)
  const onRevealRef = useRef<(() => void) | undefined>(onReveal)
  const drawPhaseRef = useRef<SphereDrawPhase>('idle')
  const prevFormationRef = useRef<Stage3dFormation>(formation)
  const hoveredKeyRef = useRef<string | null>(null)
  const fxStateRef = useRef<{
    sparks: ClickSparkParticle[]
    ripples: ClickRipple[]
    rafId: number
  }>({
    sparks: [],
    ripples: [],
    rafId: 0,
  })
  const interactionRef = useRef<{
    pointerPressed: boolean
    dragging: boolean
    movedDist: number
    lastX: number
    lastY: number
    velY: number
    velX: number
    targetCameraZ: number
    pitchOffset: number
  }>({
    pointerPressed: false,
    dragging: false,
    movedDist: 0,
    lastX: 0,
    lastY: 0,
    velY: 0,
    velX: 0,
    targetCameraZ: IDLE_CAMERA_Z,
    pitchOffset: 0,
  })
  const lockControlRef = useRef<{ active: boolean; rotY: number; rotX: number }>({
    active: false,
    rotY: 0,
    rotX: 0,
  })
  const lockedSpriteRef = useRef<THREE.Sprite | null>(null)
  const motionRef = useRef<{ speed: number; scale: number; tiltAmp: number }>({
    speed: IDLE_RAD_PER_SEC,
    scale: 1,
    tiltAmp: IDLE_TILT_AMP,
  })

  const [drawPhase, setDrawPhase] = useState<SphereDrawPhase>('idle')
  const [rollingCandidate, setRollingCandidate] = useState<{
    name: string
    sub: string
    seed: string
    avatarUrl?: string | null
    locked?: boolean
  } | null>(null)
  const [hoveredBadge, setHoveredBadge] = useState<SlotDisplayMeta | null>(null)
  const [isDraggingCursor, setIsDraggingCursor] = useState<boolean>(false)
  const [webglFailed, setWebglFailed] = useState<boolean>(false)
  const [themePalette, setThemePalette] = useState<CanvasThemePalette>(() =>
    resolveCanvasThemePalette(),
  )
  const paletteRef = useRef<CanvasThemePalette>(themePalette)

  participantsRef.current = participants
  spotlightWinnersRef.current = spotlightWinners
  onRevealRef.current = onReveal
  drawPhaseRef.current = drawPhase
  paletteRef.current = themePalette

  const winnerSig = useMemo(
    () => spotlightWinners.map((w) => w.win_record_id).join(','),
    [spotlightWinners],
  )

  // NOTE: 皮肤或自定义主题色变化时刷新计算色调色板，驱动 3D 铭牌、星尘粒子、双轨星环与礼花同步换肤
  useEffect(() => {
    const nextPalette = resolveCanvasThemePalette(rootRef.current)
    setThemePalette(nextPalette)
    const starfield = starfieldRef.current
    if (starfield) {
      const mat = starfield.material as THREE.PointsMaterial
      mat.color.set(nextPalette.primary)
      mat.needsUpdate = true
    }
  }, [themeSkin, customPrimaryColor])

  // NOTE: 开奖演出三段式编排(5.2s)：自动接管鼠标视角 → 加速巡航 → 精准旋正锁定中奖铭牌 → 正式揭晓礼花
  useEffect(() => {
    const motion = motionRef.current
    const camera = cameraRef.current

    if (!winnerSig) {
      lockControlRef.current.active = false
      if (lockedSpriteRef.current) {
        gsap.to(lockedSpriteRef.current.scale, {
          x: BASE_SPRITE_W,
          y: BASE_SPRITE_H,
          duration: 0.45,
          ease: 'power2.out',
        })
        lockedSpriteRef.current = null
      }
      setDrawPhase('idle')
      setRollingCandidate(null)
      interactionRef.current.targetCameraZ = IDLE_CAMERA_Z
      const resetTl = gsap.timeline()
      resetTl.to(motion, {
        speed: IDLE_RAD_PER_SEC,
        scale: 1,
        tiltAmp: IDLE_TILT_AMP,
        duration: 0.9,
        ease: 'power3.out',
      })
      if (camera) {
        resetTl.to(
          camera.position,
          { z: IDLE_CAMERA_Z, duration: 0.9, ease: 'power3.out' },
          0,
        )
      }
      return () => {
        resetTl.kill()
      }
    }

    // NOTE: 开奖瞬间清除待机鼠标悬停与拖拽状态，交由导演镜头接管
    interactionRef.current.pointerPressed = false
    interactionRef.current.dragging = false
    interactionRef.current.pitchOffset = 0
    interactionRef.current.velX = 0
    interactionRef.current.velY = 0
    hoveredKeyRef.current = null
    setHoveredBadge(null)
    setIsDraggingCursor(false)

    lockControlRef.current.active = false
    if (lockedSpriteRef.current) {
      lockedSpriteRef.current.scale.set(BASE_SPRITE_W, BASE_SPRITE_H, 1)
      lockedSpriteRef.current = null
    }
    cacheRef.current.forEach((entry) => {
      entry.sprite.scale.set(BASE_SPRITE_W, BASE_SPRITE_H, 1)
      entry.sprite.renderOrder = 0
    })
    setDrawPhase('spinning')

    let rollTimerId = 0
    let disposed = false
    const spinStartMs = performance.now()
    const totalMs = SPHERE_DRAW_DURATION_SEC * 1000
    const lockWindowMs = totalMs - 850
    const winners = spotlightWinnersRef.current
    const primaryWinner = winners[0]
    const winnerLuckySet = new Set(winners.map((w) => w.lucky_number))

    const scheduleNextCandidate = () => {
      if (disposed) return
      const elapsed = performance.now() - spinStartMs
      if (elapsed >= lockWindowMs && primaryWinner) {
        const extraSuffix = winners.length > 1 ? ` · 共 ${winners.length} 位中奖` : ''
        setRollingCandidate({
          name: primaryWinner.display_name,
          sub: `${primaryWinner.lucky_number}${extraSuffix}`,
          seed: `${primaryWinner.lucky_number}-${primaryWinner.display_name}`,
          avatarUrl: primaryWinner.avatar_url,
          locked: true,
        })
        return
      }

      const pool = participantsRef.current
      const nonWinners = pool.filter((p) => !winnerLuckySet.has(p.lucky_number))
      const pickPool = nonWinners.length > 0 ? nonWinners : pool
      if (pickPool.length > 0) {
        const chosen = pickPool[Math.floor(Math.random() * pickPool.length)]
        setRollingCandidate({
          name: chosen.display_name,
          sub: `${chosen.lucky_number}${chosen.group_name ? ` · ${chosen.group_name}` : ''}`,
          seed: `${chosen.lucky_number}-${chosen.display_name}`,
          avatarUrl: chosen.avatar_url,
          locked: false,
        })
      }
      const progress = Math.min(1, elapsed / lockWindowMs)
      let delayMs = 130
      if (progress < 0.28) {
        delayMs = 185 - (progress / 0.28) * 60
      } else if (progress > 0.72) {
        const slowProgress = (progress - 0.72) / 0.28
        delayMs = 135 + slowProgress * slowProgress * 190
      }
      rollTimerId = window.setTimeout(scheduleNextCandidate, delayMs)
    }
    scheduleNextCandidate()

    const lockTweens: gsap.core.Tween[] = []
    const spinTl = gsap.timeline({
      onComplete: () => {
        disposed = true
        window.clearTimeout(rollTimerId)
        setRollingCandidate(null)
        setDrawPhase('revealed')
        onRevealRef.current?.()
      },
    })

    // 阶段 1 (0.0s ~ 1.4s)：3D 阵型平滑加速，镜头缓缓前推
    spinTl.to(
      motion,
      {
        speed: PEAK_SPIN_RAD_PER_SEC,
        scale: 1.07,
        tiltAmp: 0.12,
        duration: 1.4,
        ease: 'power2.inOut',
      },
      0,
    )
    if (camera) {
      spinTl.to(camera.position, { z: 356, duration: 1.4, ease: 'power2.out' }, 0)
    }

    // 阶段 2+3 (1.4s ~ 5.2s)：使用 C1 速度连续的三次 Hermite 曲线将中奖铭牌自然顺滑地旋至镜头正中央
    spinTl.call(
      () => {
        const group = groupRef.current
        if (!group || !primaryWinner) return
        const matchedParticipant = participantsRef.current.find(
          (p) => p.lucky_number === primaryWinner.lucky_number,
        )
        const targetKey = matchedParticipant ? `p-${matchedParticipant.id}` : 'winner-0'
        const targetEntry = cacheRef.current.get(targetKey)
        if (!targetEntry) return

        const { x, y, z } = targetEntry.sprite.position
        const rXz = Math.hypot(x, z)
        const baseTargetY = rXz > 0.001 ? -Math.atan2(x, z) : 0
        const targetRotX = rXz > 0.001 || Math.abs(y) > 0.001 ? Math.atan2(y, rXz) : 0
        const clampedTargetX = Math.max(-MAX_PITCH_RAD, Math.min(MAX_PITCH_RAD, targetRotX))
        const startY = group.rotation.y
        const startX = group.rotation.x
        const glideDuration = SPHERE_DRAW_DURATION_SEC - 1.4
        const v0 = motion.speed
        const v0D = v0 * glideDuration
        const twoPi = Math.PI * 2

        const minDelta = Math.max(3.6, v0D / 2.7)
        let deltaY = (baseTargetY - startY) % twoPi
        if (deltaY < 0) deltaY += twoPi
        while (deltaY < minDelta) {
          deltaY += twoPi
        }

        lockControlRef.current.rotY = startY
        lockControlRef.current.rotX = startX
        lockControlRef.current.active = true
        lockedSpriteRef.current = targetEntry.sprite
        targetEntry.sprite.renderOrder = 20

        const driver = { u: 0 }
        lockTweens.push(
          gsap.to(driver, {
            u: 1,
            duration: glideDuration,
            ease: 'none',
            onUpdate: () => {
              const u = driver.u
              const u2 = u * u
              const u3 = u2 * u
              const offset = u3 * (v0D - 2 * deltaY) + u2 * (3 * deltaY - 2 * v0D) + u * v0D
              lockControlRef.current.rotY = startY + offset
            },
          }),
          gsap.to(lockControlRef.current, {
            rotX: clampedTargetX,
            duration: glideDuration,
            ease: 'sine.inOut',
          }),
          gsap.to(targetEntry.sprite.scale, {
            x: 68,
            y: 29,
            delay: glideDuration - 1.15,
            duration: 1.05,
            ease: 'power2.out',
          }),
        )
      },
      [],
      1.4,
    )

    spinTl.to(
      motion,
      {
        scale: 1,
        tiltAmp: 0.05,
        duration: 3.8,
        ease: 'sine.inOut',
      },
      1.4,
    )
    if (camera) {
      spinTl.to(camera.position, { z: REVEAL_CAMERA_Z, duration: 3.8, ease: 'power2.out' }, 1.4)
    }

    return () => {
      disposed = true
      window.clearTimeout(rollTimerId)
      spinTl.kill()
      lockTweens.forEach((tw) => tw.kill())
    }
  }, [winnerSig])

  const visibleSlice = useMemo(() => {
    const baseSlice =
      participants.length <= MAX_VISIBLE_SLOTS
        ? [...participants]
        : Array.from(
            { length: MAX_VISIBLE_SLOTS },
            (_, i) => participants[Math.floor((i * participants.length) / MAX_VISIBLE_SLOTS)],
          )

    if (spotlightWinners.length === 0) {
      return baseSlice
    }

    // NOTE: 超过 240 人采样时，强制确保所有中奖者铭牌都存在于 3D 槽位中，避免定格锁定找不到目标节点
    const includedLucky = new Set(baseSlice.map((p) => p.lucky_number))
    const winnerLuckySet = new Set(spotlightWinners.map((w) => w.lucky_number))
    const participantByLucky = new Map(participants.map((p) => [p.lucky_number, p]))
    let replaceCursor = baseSlice.length - 1

    for (const win of spotlightWinners) {
      if (includedLucky.has(win.lucky_number)) continue
      const fullParticipant = participantByLucky.get(win.lucky_number)
      if (!fullParticipant) continue
      if (baseSlice.length < MAX_VISIBLE_SLOTS) {
        baseSlice.push(fullParticipant)
        includedLucky.add(win.lucky_number)
      } else {
        while (replaceCursor >= 0 && winnerLuckySet.has(baseSlice[replaceCursor].lucky_number)) {
          replaceCursor -= 1
        }
        if (replaceCursor >= 0) {
          includedLucky.delete(baseSlice[replaceCursor].lucky_number)
          baseSlice[replaceCursor] = fullParticipant
          includedLucky.add(win.lucky_number)
          replaceCursor -= 1
        }
      }
    }

    return baseSlice
  }, [participants, spotlightWinners])

  // NOTE: WebGLRenderer 仅在组件挂载时创建一次，同时绑定待机鼠标交互（拖拽旋转、滚轮缩放、悬停拾取、点击粒子、双击复位）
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
    const camera = new THREE.PerspectiveCamera(52, width / height, 0.1, 1400)
    camera.position.z = IDLE_CAMERA_Z
    cameraRef.current = camera

    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    container.appendChild(renderer.domElement)

    const group = new THREE.Group()
    scene.add(group)
    groupRef.current = group

    // 氛围 3D 景深星尘粒子（增强拖拽与缩放时的立体空间层次）
    const starCount = 260
    const starPositions = new Float32Array(starCount * 3)
    for (let i = 0; i < starCount; i += 1) {
      const r = 240 + Math.random() * 280
      const phi = Math.acos(2 * Math.random() - 1)
      const theta = Math.random() * Math.PI * 2
      starPositions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      starPositions[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta)
      starPositions[i * 3 + 2] = r * Math.cos(phi)
    }
    const starGeometry = new THREE.BufferGeometry()
    starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    const starMaterial = new THREE.PointsMaterial({
      color: new THREE.Color(paletteRef.current.primary),
      size: 2.6,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    })
    const starfield = new THREE.Points(starGeometry, starMaterial)
    scene.add(starfield)
    starfieldRef.current = starfield

    const raycaster = new THREE.Raycaster()
    const pointerNdc = new THREE.Vector2()
    const cache = cacheRef.current
    const fxState = fxStateRef.current
    const domEl = renderer.domElement
    let contextLost = false
    let frameId = 0
    let lastTime = performance.now()

    /**
     * 在点击屏幕坐标处绽放主题色星光粒子与光环涟漪
     */
    const spawnClickBurst = (clientX: number, clientY: number, strong: boolean) => {
      const fxCanvas = fxCanvasRef.current
      if (!fxCanvas) return
      const rect = fxCanvas.getBoundingClientRect()
      const localX = clientX - rect.left
      const localY = clientY - rect.top
      const palette = paletteRef.current
      const colors = [palette.primary, palette.accentGold, palette.onSurface]
      const sparkCount = strong ? 24 : 12

      for (let i = 0; i < sparkCount; i += 1) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35
        const speed = (strong ? 2.2 : 1.4) + Math.random() * (strong ? 4.2 : 2.6)
        fxStateRef.current.sparks.push({
          x: localX,
          y: localY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.8 + Math.random() * 2.8,
          color: colors[i % colors.length],
          alpha: 0.95,
        })
      }
      fxStateRef.current.ripples.push({
        x: localX,
        y: localY,
        radius: 6,
        maxRadius: strong ? 72 : 44,
        color: strong ? palette.accentGold : palette.primary,
        alpha: 0.72,
      })

      if (fxStateRef.current.rafId === 0) {
        const tickFx = () => {
          const canvas = fxCanvasRef.current
          const ctx = canvas?.getContext('2d')
          if (!canvas || !ctx) {
            fxStateRef.current.rafId = 0
            return
          }
          const dpr = Math.min(window.devicePixelRatio || 1, 2)
          const cw = canvas.clientWidth || window.innerWidth
          const ch = canvas.clientHeight || window.innerHeight
          if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) {
            canvas.width = Math.round(cw * dpr)
            canvas.height = Math.round(ch * dpr)
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
          ctx.clearRect(0, 0, cw, ch)

          const nextSparks: ClickSparkParticle[] = []
          for (const spark of fxStateRef.current.sparks) {
            spark.x += spark.vx
            spark.y += spark.vy
            spark.vx *= 0.95
            spark.vy *= 0.95
            spark.alpha -= 0.026
            if (spark.alpha > 0.02) {
              ctx.save()
              ctx.globalAlpha = spark.alpha
              ctx.fillStyle = spark.color
              ctx.beginPath()
              ctx.arc(spark.x, spark.y, spark.size, 0, Math.PI * 2)
              ctx.fill()
              ctx.restore()
              nextSparks.push(spark)
            }
          }
          fxStateRef.current.sparks = nextSparks

          const nextRipples: ClickRipple[] = []
          for (const ripple of fxStateRef.current.ripples) {
            ripple.radius += (ripple.maxRadius - ripple.radius) * 0.14
            ripple.alpha -= 0.032
            if (ripple.alpha > 0.02) {
              ctx.save()
              ctx.globalAlpha = ripple.alpha
              ctx.strokeStyle = ripple.color
              ctx.lineWidth = 1.6
              ctx.beginPath()
              ctx.arc(ripple.x, ripple.y, ripple.radius, 0, Math.PI * 2)
              ctx.stroke()
              ctx.restore()
              nextRipples.push(ripple)
            }
          }
          fxStateRef.current.ripples = nextRipples

          if (nextSparks.length > 0 || nextRipples.length > 0) {
            fxStateRef.current.rafId = window.requestAnimationFrame(tickFx)
          } else {
            ctx.clearRect(0, 0, cw, ch)
            fxStateRef.current.rafId = 0
          }
        }
        fxStateRef.current.rafId = window.requestAnimationFrame(tickFx)
      }
    }

    /**
     * 使用 Raycaster 检测指针当前命中的 3D 名牌条目
     */
    const pickSpriteEntry = (clientX: number, clientY: number): CachedSpriteEntry | null => {
      const rect = domEl.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) return null
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1
      raycaster.setFromCamera(pointerNdc, camera)
      const intersects = raycaster.intersectObjects(group.children, false)
      if (intersects.length === 0) return null
      const hitObject = intersects[0].object
      for (const entry of cache.values()) {
        if (entry.sprite === hitObject) {
          return entry
        }
      }
      return null
    }

    /**
     * 切换当前悬停高亮的名牌并平滑缩放
     */
    const updateHoverState = (entry: CachedSpriteEntry | null) => {
      const nextKey = entry?.meta.key ?? null
      if (hoveredKeyRef.current === nextKey) return

      if (hoveredKeyRef.current) {
        const prevEntry = cache.get(hoveredKeyRef.current)
        if (prevEntry && prevEntry.sprite !== lockedSpriteRef.current) {
          prevEntry.sprite.renderOrder = 0
          gsap.to(prevEntry.sprite.scale, {
            x: BASE_SPRITE_W,
            y: BASE_SPRITE_H,
            duration: 0.25,
            ease: 'power2.out',
            overwrite: true,
          })
        }
      }

      hoveredKeyRef.current = nextKey
      if (entry) {
        entry.sprite.renderOrder = 10
        gsap.to(entry.sprite.scale, {
          x: HOVER_SPRITE_W,
          y: HOVER_SPRITE_H,
          duration: 0.26,
          ease: 'back.out(1.6)',
          overwrite: true,
        })
        setHoveredBadge(entry.meta)
      } else {
        setHoveredBadge(null)
      }
    }

    const handlePointerDown = (event: PointerEvent) => {
      if (drawPhaseRef.current !== 'idle' || event.button !== 0) return
      const state = interactionRef.current
      state.pointerPressed = true
      state.dragging = false
      state.movedDist = 0
      state.lastX = event.clientX
      state.lastY = event.clientY
      try {
        domEl.setPointerCapture(event.pointerId)
      } catch {
        // NOTE: 忽略不支持 pointer capture 的特殊输入设备
      }
    }

    const handlePointerMove = (event: PointerEvent) => {
      if (drawPhaseRef.current !== 'idle') return
      const state = interactionRef.current
      if (state.pointerPressed) {
        const dx = event.clientX - state.lastX
        const dy = event.clientY - state.lastY
        state.lastX = event.clientX
        state.lastY = event.clientY
        state.movedDist += Math.hypot(dx, dy)

        // NOTE: 仅在真正拖过阈值后进入拖拽态，轻点名牌时完全不打断原有 3D 自转动画
        if (!state.dragging && state.movedDist >= DRAG_THRESHOLD_PX) {
          state.dragging = true
          state.velX = 0
          state.velY = 0
          setIsDraggingCursor(true)
        }

        if (state.dragging) {
          const rotDeltaY = dx * 0.0055
          const rotDeltaX = dy * 0.0045
          group.rotation.y += rotDeltaY
          state.pitchOffset = Math.max(
            -MAX_PITCH_RAD,
            Math.min(MAX_PITCH_RAD, state.pitchOffset + rotDeltaX),
          )
          state.velY = rotDeltaY * 55
          state.velX = rotDeltaX * 55
        }
        return
      }

      const hit = pickSpriteEntry(event.clientX, event.clientY)
      updateHoverState(hit)
    }

    const handlePointerUp = (event: PointerEvent) => {
      const state = interactionRef.current
      if (!state.pointerPressed) return
      const wasDragging = state.dragging
      state.pointerPressed = false
      state.dragging = false
      if (wasDragging) {
        setIsDraggingCursor(false)
      }
      try {
        domEl.releasePointerCapture(event.pointerId)
      } catch {
        // ignore
      }

      // NOTE: 判定为轻点（非拖拽）时触发点击反馈：命中名牌时脉冲放大并绽放星光粒子
      if (drawPhaseRef.current === 'idle' && state.movedDist < 6) {
        const hit = pickSpriteEntry(event.clientX, event.clientY)
        spawnClickBurst(event.clientX, event.clientY, Boolean(hit))
        if (hit) {
          gsap.fromTo(
            hit.sprite.scale,
            { x: HOVER_SPRITE_W * 1.18, y: HOVER_SPRITE_H * 1.18 },
            {
              x: HOVER_SPRITE_W,
              y: HOVER_SPRITE_H,
              duration: 0.45,
              ease: 'elastic.out(1, 0.45)',
              overwrite: true,
            },
          )
        }
      }
    }

    const handlePointerLeave = () => {
      if (!interactionRef.current.pointerPressed) {
        updateHoverState(null)
      }
    }

    const handleWheel = (event: WheelEvent) => {
      if (drawPhaseRef.current !== 'idle') return
      event.preventDefault()
      const state = interactionRef.current
      state.targetCameraZ = Math.max(
        MIN_CAMERA_Z,
        Math.min(MAX_CAMERA_Z, state.targetCameraZ + event.deltaY * 0.35),
      )
    }

    const handleDoubleClick = () => {
      if (drawPhaseRef.current !== 'idle') return
      const state = interactionRef.current
      state.velX = 0
      state.velY = 0
      state.targetCameraZ = IDLE_CAMERA_Z
      gsap.to(state, { pitchOffset: 0, duration: 0.75, ease: 'power3.out' })
      gsap.to(camera.position, { z: IDLE_CAMERA_Z, duration: 0.75, ease: 'power3.out' })
    }

    const handleContextLost = (event: Event) => {
      event.preventDefault()
      contextLost = true
    }
    const handleContextRestored = () => {
      contextLost = false
      lastTime = performance.now()
    }

    domEl.addEventListener('pointerdown', handlePointerDown)
    domEl.addEventListener('pointermove', handlePointerMove)
    domEl.addEventListener('pointerup', handlePointerUp)
    domEl.addEventListener('pointercancel', handlePointerUp)
    domEl.addEventListener('pointerleave', handlePointerLeave)
    domEl.addEventListener('wheel', handleWheel, { passive: false })
    domEl.addEventListener('dblclick', handleDoubleClick)
    domEl.addEventListener('webglcontextlost', handleContextLost, false)
    domEl.addEventListener('webglcontextrestored', handleContextRestored, false)

    const animate = (now: number) => {
      frameId = window.requestAnimationFrame(animate)
      const dt = Math.min(MAX_DELTA_SECONDS, Math.max(0, (now - lastTime) / 1000))
      lastTime = now
      if (contextLost) return

      const { speed, scale, tiltAmp } = motionRef.current
      const state = interactionRef.current

      if (lockControlRef.current.active) {
        group.rotation.y = lockControlRef.current.rotY
        group.rotation.x = lockControlRef.current.rotX
      } else if (drawPhaseRef.current === 'idle') {
        const idleTilt = Math.sin(now * IDLE_TILT_FREQ) * tiltAmp
        if (!state.dragging) {
          // NOTE: 叠加式交互：基础自转与呼吸起伏永不中断，拖拽惯性平滑叠加在其上并自然衰减
          group.rotation.y += (speed + state.velY) * dt
          state.pitchOffset = Math.max(
            -MAX_PITCH_RAD,
            Math.min(MAX_PITCH_RAD, state.pitchOffset + state.velX * dt),
          )
          const damping = Math.pow(0.92, dt * 60)
          state.velY *= damping
          state.velX *= damping
          if (Math.abs(state.velY) < 0.001) state.velY = 0
          if (Math.abs(state.velX) < 0.001) state.velX = 0
          state.pitchOffset *= Math.pow(0.988, dt * 60)
          if (Math.abs(state.pitchOffset) < 0.0005) state.pitchOffset = 0
        }
        group.rotation.x = Math.max(
          -MAX_PITCH_RAD,
          Math.min(MAX_PITCH_RAD, idleTilt + state.pitchOffset),
        )
        // 待机滚轮缩放平滑插值（不打断旋转）
        camera.position.z += (state.targetCameraZ - camera.position.z) * Math.min(1, dt * 8)
      } else {
        group.rotation.y += speed * dt
        group.rotation.x = Math.sin(now * IDLE_TILT_FREQ) * tiltAmp
      }

      // 背景星尘反向缓慢漂移，增强 3D 视差感
      starfield.rotation.y -= dt * 0.035
      starfield.rotation.x = Math.sin(now * 0.00012) * 0.08

      group.scale.set(scale, scale, scale)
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
      if (fxState.rafId) {
        window.cancelAnimationFrame(fxState.rafId)
        fxState.rafId = 0
      }
      window.removeEventListener('resize', handleResize)
      domEl.removeEventListener('pointerdown', handlePointerDown)
      domEl.removeEventListener('pointermove', handlePointerMove)
      domEl.removeEventListener('pointerup', handlePointerUp)
      domEl.removeEventListener('pointercancel', handlePointerUp)
      domEl.removeEventListener('pointerleave', handlePointerLeave)
      domEl.removeEventListener('wheel', handleWheel)
      domEl.removeEventListener('dblclick', handleDoubleClick)
      domEl.removeEventListener('webglcontextlost', handleContextLost, false)
      domEl.removeEventListener('webglcontextrestored', handleContextRestored, false)
      cache.forEach((entry) => {
        group.remove(entry.sprite)
        disposeSpriteEntry(entry)
      })
      cache.clear()
      starGeometry.dispose()
      starMaterial.dispose()
      starfieldRef.current = null
      groupRef.current = null
      cameraRef.current = null
      renderer.dispose()
      renderer.forceContextLoss()
      if (domEl.parentNode === container) {
        container.removeChild(domEl)
      }
    }
  }, [])

  // NOTE: 增量复用/更新 Sprite 与纹理缓存；切换 3D 阵型时通过 GSAP 原地变形过渡，持续平滑旋转不重置角度
  useEffect(() => {
    const group = groupRef.current
    if (!group || webglFailed) return

    const cache = cacheRef.current
    const items: SlotDisplayMeta[] =
      visibleSlice.length > 0
        ? visibleSlice.map((person) => ({
            key: `p-${person.id}`,
            label: person.display_name,
            subLabel: `${person.lucky_number} · ${person.group_name}`,
            seed: `${person.lucky_number}-${person.display_name}`,
            avatarUrl: person.avatar_url,
            boosted: person.weight_bonus > 1,
          }))
        : [
            {
              key: 'placeholder-empty',
              label: '虚位以待',
              subLabel: '扫码加入盛典奖池',
              seed: 'placeholder-empty',
              avatarUrl: null,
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

    const formationChanged = prevFormationRef.current !== formation
    prevFormationRef.current = formation

    const paletteSig = `${themePalette.surface}|${themePalette.surfaceContainer}|${themePalette.surfaceHighest}|${themePalette.primary}|${themePalette.accentGold}|${themePalette.onSurface}`
    const count = items.length
    const morphTweens: gsap.core.Tween[] = []
    let cancelled = false

    for (let i = 0; i < count; i += 1) {
      const item = items[i]
      const cachedImg = getCachedAvatarImage(item.avatarUrl)
      const imgReadyTag = cachedImg ? 'img' : 'fallback'
      const signature = `${item.label}|${item.subLabel}|${item.avatarUrl || ''}|${imgReadyTag}|${item.boosted ? '2' : '1'}|${paletteSig}`
      let entry = cache.get(item.key)
      let isNew = false

      if (!entry) {
        const texture = buildBadgeTexture(
          item.label,
          item.subLabel,
          item.seed,
          cachedImg,
          item.boosted,
          themePalette,
        )
        const material = new THREE.SpriteMaterial({ map: texture })
        const sprite = new THREE.Sprite(material)
        sprite.scale.set(BASE_SPRITE_W, BASE_SPRITE_H, 1)
        group.add(sprite)
        entry = { signature, meta: item, texture, material, sprite }
        cache.set(item.key, entry)
        isNew = true
      } else {
        entry.meta = item
        if (entry.signature !== signature) {
          const nextTexture = buildBadgeTexture(
            item.label,
            item.subLabel,
            item.seed,
            cachedImg,
            item.boosted,
            themePalette,
          )
          entry.material.map = nextTexture
          entry.material.needsUpdate = true
          entry.texture.dispose()
          entry.texture = nextTexture
          entry.signature = signature
        }
      }

      // NOTE: 若存在尚未缓存的真实头像，异步加载完成后原地刷新该 3D 名牌纹理并释放旧显存
      if (item.avatarUrl && !cachedImg) {
        const targetKey = item.key
        const expectedAvatarUrl = item.avatarUrl
        void loadAvatarImage(expectedAvatarUrl).then((loadedImg) => {
          if (cancelled || !loadedImg) return
          const currentEntry = cache.get(targetKey)
          if (!currentEntry || currentEntry.meta.avatarUrl !== expectedAvatarUrl) return
          const refreshedTexture = buildBadgeTexture(
            currentEntry.meta.label,
            currentEntry.meta.subLabel,
            currentEntry.meta.seed,
            loadedImg,
            currentEntry.meta.boosted,
            paletteRef.current,
          )
          currentEntry.material.map = refreshedTexture
          currentEntry.material.needsUpdate = true
          currentEntry.texture.dispose()
          currentEntry.texture = refreshedTexture
          currentEntry.signature = `${currentEntry.meta.label}|${currentEntry.meta.subLabel}|${expectedAvatarUrl}|img|${currentEntry.meta.boosted ? '2' : '1'}|${paletteSig}`
        })
      }

      const [tx, ty, tz] = computeFormationPosition(formation, i, count)
      if (formationChanged && !isNew) {
        morphTweens.push(
          gsap.to(entry.sprite.position, {
            x: tx,
            y: ty,
            z: tz,
            duration: 1.05,
            delay: (i % 24) * 0.012,
            ease: 'power3.inOut',
            overwrite: true,
          }),
        )
      } else {
        entry.sprite.position.set(tx, ty, tz)
      }
    }

    return () => {
      cancelled = true
      morphTweens.forEach((tw) => tw.kill())
    }
  }, [visibleSlice, formation, webglFailed, themePalette])

  const canvasCursor =
    drawPhase !== 'idle'
      ? 'default'
      : isDraggingCursor
        ? 'grabbing'
        : hoveredBadge
          ? 'pointer'
          : 'grab'

  return (
    <div ref={rootRef} style={{ position: 'relative', width: '100%', height: 'calc(100vh - 82px)' }}>
      {/* 双轨星环与球心柔光（随三套皮肤、自定义主题色及开奖冲刺状态动态变色缩放） */}
      <div
        className="sphere-core-glow"
        style={{
          position: 'absolute',
          left: '50%',
          top: '48%',
          transform: `translate(-50%, -50%) scale(${drawPhase === 'spinning' ? 1.24 : drawPhase === 'revealed' ? 1.04 : 1})`,
          transition: 'transform 0.9s var(--ease-out-expo), opacity 0.8s ease',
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
          transform: `translate(-50%, -50%) scale(${drawPhase === 'spinning' ? 1.08 : 1})`,
          transition: 'transform 0.9s var(--ease-out-expo), opacity 0.8s ease',
          width: 'min(92vw, 940px)',
          height: 'auto',
          pointerEvents: 'none',
          opacity: drawPhase === 'spinning' ? 1 : 0.78,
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
          当前环境不支持 3D 渲染，请在主控台切换其他舞台模式
        </div>
      ) : (
        <div
          ref={mountRef}
          style={{
            position: 'relative',
            zIndex: 2,
            width: '100%',
            height: '100%',
            cursor: canvasCursor,
            touchAction: 'none',
          }}
        />
      )}

      {/* 点击星光粒子与扩散光环特效层 */}
      <canvas
        ref={fxCanvasRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          zIndex: 12,
          pointerEvents: 'none',
        }}
      />

      {/* 开奖蓄力期：底部轻量半透明悬浮胶囊（完整保留中央 3D 视野，同步滚动展示候选人） */}
      {drawPhase === 'spinning' && spotlightWinners.length > 0 && (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            bottom: 28,
            transform: 'translateX(-50%)',
            zIndex: 20,
            pointerEvents: 'none',
          }}
        >
          <div
            className="velvet-rim-card"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 18,
              padding: '10px 28px',
              borderRadius: 999,
              borderColor: 'var(--outline-strong)',
              boxShadow:
                '0 12px 32px rgba(0, 0, 0, 0.52), 0 0 28px color-mix(in srgb, var(--primary) 24%, transparent)',
            }}
          >
            <span
              style={{
                fontSize: 13,
                letterSpacing: 1.5,
                color: rollingCandidate?.locked ? 'var(--accent-gold)' : 'var(--primary)',
                fontWeight: 700,
                whiteSpace: 'nowrap',
              }}
            >
              {rollingCandidate?.locked ? '已锁定' : '正在抽取'} · {spotlightWinners[0]?.prize_name}
            </span>
            <span
              style={{
                width: 1,
                height: 20,
                background: 'var(--outline-subtle)',
              }}
            />
            {rollingCandidate && (
              <ParticipantAvatar
                displayName={rollingCandidate.name}
                avatarUrl={rollingCandidate.avatarUrl}
                seed={rollingCandidate.seed}
                size={36}
                ringColor={rollingCandidate.locked ? 'var(--accent-gold)' : 'var(--primary)'}
                ringWidth={2}
                glow={Boolean(rollingCandidate.locked)}
              />
            )}
            <span
              className="champagne-text"
              style={{
                fontSize: 22,
                fontWeight: 800,
                letterSpacing: 1.5,
                minWidth: 112,
                textAlign: 'center',
                whiteSpace: 'nowrap',
              }}
            >
              {rollingCandidate?.name || '星河汇聚中'}
            </span>
            {rollingCandidate?.sub && (
              <span
                className="mono"
                style={{
                  fontSize: 12,
                  color: 'var(--on-surface-variant)',
                  whiteSpace: 'nowrap',
                }}
              >
                {rollingCandidate.sub}
              </span>
            )}
          </div>
        </div>
      )}

      {/* 电影级丝绒中奖仪式浮层（仅在 3D 开奖演出定格后正式揭晓） */}
      {drawPhase === 'revealed' && (
        <WinnerRevealOverlay winners={spotlightWinners} palette={themePalette} />
      )}
    </div>
  )
}
