import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * 使用 requestAnimationFrame 将后端高频推送合并到显示器刷新周期，防止大屏高频重排卡顿
 * @param initialValue 初始渲染状态
 * @returns 节流后的渲染状态与异步入队更新函数
 */
export function useGameThrottleRender<T>(initialValue: T) {
  const [renderedState, setRenderedState] = useState<T>(initialValue)
  const pendingRef = useRef<T | null>(null)
  const rafIdRef = useRef<number | null>(null)

  const scheduleUpdate = useCallback((nextValue: T) => {
    pendingRef.current = nextValue
    if (rafIdRef.current === null) {
      rafIdRef.current = window.requestAnimationFrame(() => {
        rafIdRef.current = null
        if (pendingRef.current !== null) {
          setRenderedState(pendingRef.current)
        }
      })
    }
  }, [])

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current)
      }
    }
  }, [])

  return { renderedState, scheduleUpdate }
}
