import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 使用 requestAnimationFrame 将后端高频推送合并到显示器刷新周期，防止大屏高频重排卡顿
 * @param initialValue 初始渲染状态
 * @returns 节流后的渲染状态与异步入队更新函数
 */
export function useGameThrottleRender<T>(initialValue: T) {
  const [renderedState, setRenderedState] = useState<T>(initialValue)
  const pendingRef = useRef<T>(initialValue)
  const hasPendingRef = useRef<boolean>(false)
  const rafIdRef = useRef<number | null>(null)

  const scheduleUpdate = useCallback((nextValue: T) => {
    pendingRef.current = nextValue
    hasPendingRef.current = true
    if (rafIdRef.current === null) {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null
        if (hasPendingRef.current) {
          hasPendingRef.current = false
          setRenderedState(pendingRef.current)
        }
      })
    }
  }, [])

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
        // NOTE: StrictMode 双重挂载清理时必须重置 rafIdRef，避免后续 scheduleUpdate 被永久阻塞
        rafIdRef.current = null
      }
      hasPendingRef.current = false
    }
  }, [])

  return { renderedState, scheduleUpdate }
}
