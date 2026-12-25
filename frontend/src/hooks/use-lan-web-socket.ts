import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_BASE_BACKOFF_MS = 6000
const MIN_JITTER_MS = 500
const JITTER_SPAN_MS = 2000
const HEARTBEAT_INTERVAL_MS = 15000

/**
 * 计算带 500~2500ms 随机抖动的重连等待时间，避免千人会场 Wi-Fi 闪断后引发同步重连雪崩
 * @param attempt 当前连续重连次数
 * @returns 毫秒级延迟时间
 */
export function computeJitterReconnectDelay(attempt: number): number {
  const expBase = Math.min(MAX_BASE_BACKOFF_MS, Math.pow(1.6, attempt) * 400)
  const jitter = MIN_JITTER_MS + Math.floor(Math.random() * JITTER_SPAN_MS)
  return Math.round(expBase + jitter)
}

interface UseLanWebSocketOptions {
  channelPath: '/ws/stage' | '/ws/admin' | '/ws/participant'
  enabled?: boolean
  onMessage: (payload: Record<string, unknown>) => void
}

/**
 * 管理局域网多频道 WebSocket 连接生命周期、心跳保活与平滑抖动重连
 * @param options 频道与消息回调配置
 * @returns 连接状态与 JSON 消息发送方法
 */
export function useLanWebSocket({
  channelPath,
  enabled = true,
  onMessage,
}: UseLanWebSocketOptions) {
  const [connected, setConnected] = useState<boolean>(false)
  const wsRef = useRef<WebSocket | null>(null)
  const callbackRef = useRef(onMessage)

  useEffect(() => {
    callbackRef.current = onMessage
  }, [onMessage])

  useEffect(() => {
    if (!enabled) {
      setConnected(false)
      return undefined
    }
    let unmounted = false
    let retryAttempt = 0
    let reconnectTimer: number | undefined
    let heartbeatTimer: number | undefined

    const clearHeartbeat = () => {
      if (heartbeatTimer !== undefined) {
        window.clearInterval(heartbeatTimer)
        heartbeatTimer = undefined
      }
    }

    const connect = () => {
      if (unmounted) return
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
      const socket = new WebSocket(`${protocol}//${window.location.host}${channelPath}`)
      wsRef.current = socket

      socket.onopen = () => {
        if (unmounted) {
          socket.onclose = null
          socket.close()
          return
        }
        retryAttempt = 0
        setConnected(true)
        clearHeartbeat()
        heartbeatTimer = window.setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: 'ping' }))
          }
        }, HEARTBEAT_INTERVAL_MS)
      }

      socket.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>
          if (parsed.type !== 'pong') {
            callbackRef.current(parsed)
          }
        } catch {
          // NOTE: 忽略异常格式帧，确保长连接不因单条脏数据中断
        }
      }

      socket.onclose = () => {
        setConnected(false)
        clearHeartbeat()
        if (!unmounted) {
          const delay = computeJitterReconnectDelay(retryAttempt)
          retryAttempt += 1
          reconnectTimer = window.setTimeout(connect, delay)
        }
      }
    }

    connect()

    return () => {
      unmounted = true
      if (reconnectTimer !== undefined) {
        window.clearTimeout(reconnectTimer)
        reconnectTimer = undefined
      }
      clearHeartbeat()
      // NOTE: 卸载前先置空事件回调再关闭连接，防止 CONNECTING 态关闭触发残留重连调度
      if (wsRef.current) {
        wsRef.current.onopen = null
        wsRef.current.onmessage = null
        wsRef.current.onclose = null
        wsRef.current.close()
        wsRef.current = null
      }
      setConnected(false)
    }
  }, [channelPath, enabled])

  const sendJson = useCallback((data: Record<string, unknown>) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(data))
    }
  }, [])

  return { connected, sendJson }
}
