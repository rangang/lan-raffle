/**
 * 参与者头像离线工具：
 * - 无头像时基于姓名与编号确定性生成高质感渐变首字默认头像（零外网依赖）
 * - 提供 Canvas 圆形头像绘制（供 Three.js 3D 铭牌贴图复用）
 * - 提供手机端选图自动居中裁剪与 JPEG 压缩（保障千人局域网秒传与大屏低显存占用）
 */

export interface AvatarPalette {
  from: string
  to: string
  accent: string
  text: string
}

// NOTE: 8 套与绛红丝绒/香槟金/极光暗色舞台协调的高质感默认头像配色
const AVATAR_PALETTES: readonly AvatarPalette[] = [
  { from: '#b91c1c', to: '#f59e0b', accent: '#fde68a', text: '#fffbeb' },
  { from: '#9d174d', to: '#f43f5e', accent: '#fbcfe8', text: '#fff1f2' },
  { from: '#7c2d12', to: '#ea580c', accent: '#fed7aa', text: '#fff7ed' },
  { from: '#6d28d9', to: '#ec4899', accent: '#f5d0fe', text: '#fdf4ff' },
  { from: '#1d4ed8', to: '#06b6d4', accent: '#bae6fd', text: '#f0f9ff' },
  { from: '#0f766e', to: '#10b981', accent: '#a7f3d0', text: '#ecfdf5' },
  { from: '#854d0e', to: '#eab308', accent: '#fef08a', text: '#fefce8' },
  { from: '#4338ca', to: '#8b5cf6', accent: '#ddd6fe', text: '#f5f3ff' },
]

const AVATAR_TARGET_SIZE = 256
const AVATAR_JPEG_QUALITY = 0.84

/**
 * 计算稳定字符串哈希（FNV-1a 变体），确保同一参与者在所有终端与大屏拿到一致的默认头像色板
 * @param seed 哈希种子（优先使用 lucky_number + display_name）
 * @returns 非负整数哈希值
 */
function hashSeed(seed: string): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * 根据种子获取确定性默认头像配色
 * @param seed 参与者编号或姓名
 * @returns 渐变色板
 */
export function resolveDefaultAvatarPalette(seed: string): AvatarPalette {
  const normalized = seed.trim() || 'guest'
  const idx = hashSeed(normalized) % AVATAR_PALETTES.length
  return AVATAR_PALETTES[idx]
}

/**
 * 从展示名称提取适合圆形头像中央排版的 1~2 字符缩写
 * @param displayName 参与者姓名或昵称
 * @returns 1~2 字符缩写
 */
export function extractAvatarInitials(displayName: string): string {
  const trimmed = displayName.trim()
  if (!trimmed) return '宾'

  // 中文姓名：2~4 字取最后 1~2 字更有辨识度；1 字直接返回
  const hasCjk = /[\u4e00-\u9fff]/.test(trimmed)
  if (hasCjk) {
    const chars = Array.from(trimmed)
    if (chars.length <= 2) return chars.join('')
    return chars.slice(-2).join('')
  }

  // 英文/数字昵称：按空格拆词取首字母，单词则取前两位大写
  const parts = trimmed.split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase()
  }
  return trimmed.slice(0, 2).toUpperCase()
}

export interface DrawCanvasAvatarOptions {
  displayName: string
  seed: string
  image?: HTMLImageElement | null
  ringColor: string
  ringWidth?: number
}

/**
 * 在 2D Canvas 上绘制带发光描边的圆形头像（有图片时居中裁切绘制，否则绘制渐变首字默认头像）
 * @param ctx 2D 画布上下文
 * @param cx 圆心 X
 * @param cy 圆心 Y
 * @param radius 半径
 * @param options 头像内容与描边样式配置
 */
export function drawCircularAvatarOnCanvas(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  options: DrawCanvasAvatarOptions,
): void {
  const { displayName, seed, image, ringColor, ringWidth = 3 } = options
  const palette = resolveDefaultAvatarPalette(seed || displayName)

  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.closePath()
  ctx.clip()

  if (image && image.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
    // NOTE: 等比 cover 居中裁切，防止非正方形图片拉伸变形
    const iw = image.naturalWidth
    const ih = image.naturalHeight
    const side = Math.min(iw, ih)
    const sx = (iw - side) / 2
    const sy = (ih - side) / 2
    ctx.drawImage(image, sx, sy, side, side, cx - radius, cy - radius, radius * 2, radius * 2)
  } else {
    const grad = ctx.createLinearGradient(
      cx - radius,
      cy - radius,
      cx + radius,
      cy + radius,
    )
    grad.addColorStop(0, palette.from)
    grad.addColorStop(1, palette.to)
    ctx.fillStyle = grad
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    // 左上角柔光高光球，增加立体质感
    const highlight = ctx.createRadialGradient(
      cx - radius * 0.35,
      cy - radius * 0.35,
      radius * 0.08,
      cx - radius * 0.35,
      cy - radius * 0.35,
      radius * 0.95,
    )
    highlight.addColorStop(0, 'rgba(255, 255, 255, 0.32)')
    highlight.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = highlight
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2)

    const initials = extractAvatarInitials(displayName)
    const fontSize = Math.round(radius * (initials.length > 1 ? 0.72 : 0.96))
    ctx.fillStyle = palette.text
    ctx.font = `700 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(initials, cx, cy + 1)
  }

  ctx.restore()

  // 外圈主题色/金色圆环描边
  ctx.save()
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.strokeStyle = ringColor
  ctx.lineWidth = ringWidth
  ctx.stroke()
  ctx.restore()
}

/**
 * 在浏览器端将用户选择的原始照片居中裁切为 256×256 正方形并压缩为轻量 JPEG 文件，
 * 大幅降低局域网并发上传带宽与大屏 3D 贴图显存占用
 * @param file 手机相册或相机选中的原始图片文件
 * @returns 压缩后的 File 对象
 */
export async function compressAvatarImageFile(file: File): Promise<File> {
  const objectUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('无法读取该图片，请重新选择'))
      el.src = objectUrl
    })

    const canvas = document.createElement('canvas')
    canvas.width = AVATAR_TARGET_SIZE
    canvas.height = AVATAR_TARGET_SIZE
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return file
    }

    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const sx = (img.naturalWidth - side) / 2
    const sy = (img.naturalHeight - side) / 2
    ctx.drawImage(img, sx, sy, side, side, 0, 0, AVATAR_TARGET_SIZE, AVATAR_TARGET_SIZE)

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), 'image/jpeg', AVATAR_JPEG_QUALITY)
    })
    if (!blob) {
      return file
    }
    return new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

// 全局共享的头像图片加载缓存，避免 3D 阵型切换或组件重绘时重复请求同一头像 URL
const loadedImageCache = new Map<string, HTMLImageElement>()
const pendingImageLoads = new Map<string, Promise<HTMLImageElement | null>>()

/**
 * 同步读取已缓存的头像 HTMLImageElement（未就绪时返回 null）
 * @param url 头像静态路径
 * @returns 已加载完成的图片对象或 null
 */
export function getCachedAvatarImage(url?: string | null): HTMLImageElement | null {
  if (!url) return null
  return loadedImageCache.get(url) ?? null
}

/**
 * 异步预加载头像图片并写入全局缓存（加载失败安全返回 null，调用方自动降级为默认头像）
 * @param url 头像静态路径
 * @returns 加载完成的图片对象或 null
 */
export function loadAvatarImage(url?: string | null): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null)
  const cached = loadedImageCache.get(url)
  if (cached) return Promise.resolve(cached)

  const pending = pendingImageLoads.get(url)
  if (pending) return pending

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      loadedImageCache.set(url, img)
      pendingImageLoads.delete(url)
      resolve(img)
    }
    img.onerror = () => {
      pendingImageLoads.delete(url)
      resolve(null)
    }
    img.src = url
  })
  pendingImageLoads.set(url, promise)
  return promise
}
