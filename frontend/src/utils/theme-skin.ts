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
