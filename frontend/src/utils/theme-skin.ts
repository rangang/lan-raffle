export type ThemeSkin = 'crimson' | 'aurora' | 'liquid'

export const THEME_STORAGE_KEY = 'lan_raffle_theme'

const VALID_THEME_SKINS: ReadonlySet<string> = new Set<ThemeSkin>(['crimson', 'aurora', 'liquid'])

/**
 * 校验字符串是否为受支持的主题皮肤标识
 * @param value 待校验值
 * @returns 是否为合法皮肤
 */
export function isValidThemeSkin(value: unknown): value is ThemeSkin {
  return typeof value === 'string' && VALID_THEME_SKINS.has(value)
}

/**
 * 将主题皮肤应用到根元素并同步写入 localStorage（仅存非敏感 UI 偏好）
 * @param skin 目标主题皮肤
 */
export function applyThemeSkin(skin: ThemeSkin): void {
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = skin
  }
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(THEME_STORAGE_KEY, skin)
    }
  } catch {
    // NOTE: 隐私浏览或受限 WebView 下忽略存储异常，确保内存换肤不中断
  }
}

/**
 * 读取本地已保存的主题皮肤偏好，缺失或非法时回退为默认绛红丝绒主题
 * @returns 主题皮肤标识
 */
export function loadSavedThemeSkin(): ThemeSkin {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY)
      if (isValidThemeSkin(saved)) {
        return saved
      }
    }
  } catch {
    // NOTE: 存储不可用时安全回退至默认皮肤
  }
  return 'crimson'
}

/**
 * 监听跨窗口 storage 事件，实现控制台切换皮肤时同机大屏窗口免刷新瞬间同步换肤
 * @param onChange 皮肤变更回调
 * @returns 取消监听函数
 */
export function subscribeThemeSkinSync(onChange?: (skin: ThemeSkin) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {}
  }

  const handleStorage = (event: StorageEvent) => {
    if (event.key !== THEME_STORAGE_KEY) return
    const nextSkin: ThemeSkin = isValidThemeSkin(event.newValue) ? event.newValue : 'crimson'
    if (typeof document !== 'undefined') {
      document.documentElement.dataset.theme = nextSkin
    }
    onChange?.(nextSkin)
  }

  window.addEventListener('storage', handleStorage)
  return () => {
    window.removeEventListener('storage', handleStorage)
  }
}

export interface CanvasThemePalette {
  surface: string
  surfaceContainer: string
  surfaceHigh: string
  surfaceHighest: string
  primary: string
  onPrimary: string
  accentGold: string
  onSurface: string
  borderSubtle: string
  danger: string
}

const DEFAULT_CANVAS_PALETTE: CanvasThemePalette = {
  surface: '#14070b',
  surfaceContainer: '#260f16',
  surfaceHigh: '#33151e',
  surfaceHighest: '#421c27',
  primary: '#f3c6b6',
  onPrimary: '#2b0d12',
  accentGold: '#f5d0a9',
  onSurface: '#faf3f0',
  borderSubtle: 'rgba(243, 198, 182, 0.36)',
  danger: '#fb7185',
}

/**
 * 从指定容器或根元素的计算样式中实时读取当前皮肤与自定义主题色调色板，供 Canvas / Three.js 动态消费
 * @param targetEl 优先读取的 DOM 节点（支持捕获容器级内联 --primary 覆盖）
 * @returns 规范化的调色板对象
 */
export function resolveCanvasThemePalette(targetEl?: Element | null): CanvasThemePalette {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return DEFAULT_CANVAS_PALETTE
  }
  const el = targetEl ?? document.documentElement
  const styles = window.getComputedStyle(el)
  const readVar = (name: string, fallback: string): string => {
    const val = styles.getPropertyValue(name).trim()
    return val || fallback
  }

  return {
    surface: readVar('--surface', DEFAULT_CANVAS_PALETTE.surface),
    surfaceContainer: readVar('--surface-container', DEFAULT_CANVAS_PALETTE.surfaceContainer),
    surfaceHigh: readVar('--surface-high', DEFAULT_CANVAS_PALETTE.surfaceHigh),
    surfaceHighest: readVar('--surface-highest', DEFAULT_CANVAS_PALETTE.surfaceHighest),
    primary: readVar('--primary', DEFAULT_CANVAS_PALETTE.primary),
    onPrimary: readVar('--on-primary', DEFAULT_CANVAS_PALETTE.onPrimary),
    accentGold: readVar('--accent-gold', readVar('--secondary', DEFAULT_CANVAS_PALETTE.accentGold)),
    onSurface: readVar('--on-surface', DEFAULT_CANVAS_PALETTE.onSurface),
    borderSubtle: readVar('--border-subtle', DEFAULT_CANVAS_PALETTE.borderSubtle),
    danger: readVar('--danger', DEFAULT_CANVAS_PALETTE.danger),
  }
}
