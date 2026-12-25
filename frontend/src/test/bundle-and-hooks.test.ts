import { describe, expect, it } from 'vitest'
import { computeJitterReconnectDelay } from '../hooks/use-lan-web-socket'

describe('useLanWebSocket jitter backoff', () => {
  it('adds 500ms~2500ms jitter to prevent 1000-client reconnect thundering herd', () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const delay = computeJitterReconnectDelay(attempt)
      expect(delay).toBeGreaterThanOrEqual(500)
      expect(delay).toBeLessThanOrEqual(8500)
    }
  })
})
