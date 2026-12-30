import { useCallback, useEffect, useState } from 'react'

interface DocumentWithWebkitFullscreen extends Document {
  webkitFullscreenElement?: Element | null
  webkitExitFullscreen?: () => Promise<void> | void
}

interface ElementWithWebkitFullscreen extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void
}

/**
 * 读取浏览器原生 Fullscreen API 的当前全屏状态
 * @returns 是否处于 DOM 全屏状态
 */
function readDomFullscreen(): boolean {
  if (typeof document === 'undefined') {
    return false
  }
  const doc = document as DocumentWithWebkitFullscreen
  return Boolean(doc.fullscreenElement ?? doc.webkitFullscreenElement)
}

/**
 * 判断当前是否运行在 Tauri v2 桌面端 WebView 环境中
 * @returns 是否处于 Tauri 环境
 */
function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/**
 * 封装大屏舞台的全屏状态同步与切换能力：
 * 桌面端优先使用 Tauri v2 原生窗口全屏（与副屏投放默认全屏保持一致），
 * 浏览器联调或原生接口不可用时平滑回退至浏览器 Fullscreen API。
 * @returns 当前全屏状态与切换方法
 */
export function useStageFullscreen() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() => readDomFullscreen())

  const syncFullscreenState = useCallback(async () => {
    if (isTauriRuntime()) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window')
        const nativeFullscreen = await getCurrentWindow().isFullscreen()
        setIsFullscreen(nativeFullscreen || readDomFullscreen())
        return
      } catch {
        // NOTE: 当 Tauri 窗口状态读取失败时，回退至 DOM Fullscreen 状态避免界面假死
      }
    }
    setIsFullscreen(readDomFullscreen())
  }, [])

  useEffect(() => {
    void syncFullscreenState()

    const handleChange = () => {
      void syncFullscreenState()
    }

    document.addEventListener('fullscreenchange', handleChange)
    document.addEventListener('webkitfullscreenchange', handleChange)
    // NOTE: 监听 resize 以捕捉系统快捷键（如 F11 / Ctrl+Cmd+F / Esc）触发的原生窗口全屏变化
    window.addEventListener('resize', handleChange)

    return () => {
      document.removeEventListener('fullscreenchange', handleChange)
      document.removeEventListener('webkitfullscreenchange', handleChange)
      window.removeEventListener('resize', handleChange)
    }
  }, [syncFullscreenState])

  const toggleFullscreen = useCallback(async () => {
    const nextFullscreen = !isFullscreen

    if (isTauriRuntime()) {
      try {
        const { getCurrentWindow } = await import('@tauri-apps/api/window')
        const currentWindow = getCurrentWindow()
        // NOTE: 若同时处于 DOM 全屏，退出时一并释放，避免双层全屏需要按两次退出
        if (!nextFullscreen && readDomFullscreen()) {
          const doc = document as DocumentWithWebkitFullscreen
          if (doc.exitFullscreen) {
            await doc.exitFullscreen()
          } else if (doc.webkitExitFullscreen) {
            await doc.webkitExitFullscreen()
          }
        }
        await currentWindow.setFullscreen(nextFullscreen)
        setIsFullscreen(nextFullscreen)
        return
      } catch {
        // NOTE: 原生窗口切换失败时平滑降级至浏览器 Fullscreen API
      }
    }

    try {
      const doc = document as DocumentWithWebkitFullscreen
      const rootEl = document.documentElement as ElementWithWebkitFullscreen
      if (nextFullscreen) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen()
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen()
        }
      } else if (doc.exitFullscreen) {
        await doc.exitFullscreen()
      } else if (doc.webkitExitFullscreen) {
        await doc.webkitExitFullscreen()
      }
      setIsFullscreen(readDomFullscreen())
    } catch {
      // NOTE: 浏览器拒绝全屏请求时同步真实状态，避免图标状态与实际窗口不一致
      await syncFullscreenState()
    }
  }, [isFullscreen, syncFullscreenState])

  return { isFullscreen, toggleFullscreen }
}
