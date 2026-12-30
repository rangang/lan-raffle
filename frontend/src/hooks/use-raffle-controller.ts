import { useCallback, useRef, useState } from 'react'
import { requestJson } from '../services/api-client'
import type { PrizeTierItem, VisualTheme, WinnerAdmin } from '../types/domain'

/**
 * 封装导播台奖项创建、服务端真随机抽取、缺席作废即刻补抽与 6 位核销码验证逻辑
 * @param onStateChanged 状态变更后刷新看板回调
 * @returns 抽奖执行状态与操作方法集
 */
export function useRaffleController(onStateChanged: () => Promise<void>) {
  const [drawing, setDrawing] = useState<boolean>(false)
  const [lastDrawnWinners, setLastDrawnWinners] = useState<WinnerAdmin[]>([])
  const drawingLockRef = useRef<boolean>(false)

  const createPrize = useCallback(
    async (input: {
      name: string
      reward_desc: string
      total_quota: number
      batch_size: number
      allow_repeat_win: boolean
      target_group?: string
      visual_theme: VisualTheme
      image_url?: string | null
    }) => {
      await requestJson<PrizeTierItem>('/api/v1/admin/prizes', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      await onStateChanged()
    },
    [onStateChanged],
  )

  const updatePrize = useCallback(
    async (
      prizeId: number,
      input: {
        name: string
        reward_desc: string
        total_quota: number
        batch_size: number
        allow_repeat_win: boolean
        target_group?: string | null
        visual_theme: VisualTheme
        image_url?: string | null
      },
    ) => {
      await requestJson<PrizeTierItem>(`/api/v1/admin/prizes/${prizeId}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      })
      await onStateChanged()
    },
    [onStateChanged],
  )

  const deletePrize = useCallback(
    async (prizeId: number) => {
      await requestJson<void>(`/api/v1/admin/prizes/${prizeId}`, {
        method: 'DELETE',
      })
      await onStateChanged()
    },
    [onStateChanged],
  )

  const resetPrize = useCallback(
    async (prizeId: number) => {
      const result = await requestJson<{ reset: boolean; prize_id: number; cleared_count: number }>(
        `/api/v1/admin/prizes/${prizeId}/reset`,
        {
          method: 'POST',
        },
      )
      setLastDrawnWinners([])
      await onStateChanged()
      return result
    },
    [onStateChanged],
  )

  const resetAllRaffle = useCallback(async () => {
    const result = await requestJson<{ reset: boolean; cleared_count: number }>(
      '/api/v1/admin/raffle/reset',
      {
        method: 'POST',
      },
    )
    setLastDrawnWinners([])
    await onStateChanged()
    return result
  }, [onStateChanged])

  const executeDraw = useCallback(
    async (params: {
      prize_tier_id: number
      count?: number
      require_currently_online: boolean
      candidate_participant_ids?: number[]
    }) => {
      // NOTE: 使用同步 ref 锁防止同帧双击触发重复开奖请求
      if (drawingLockRef.current) {
        return []
      }
      drawingLockRef.current = true
      setDrawing(true)
      try {
        const winners = await requestJson<WinnerAdmin[]>('/api/v1/admin/raffle/draw', {
          method: 'POST',
          body: JSON.stringify(params),
        })
        setLastDrawnWinners(winners)
        await onStateChanged()
        return winners
      } finally {
        drawingLockRef.current = false
        setDrawing(false)
      }
    },
    [onStateChanged],
  )

  const forfeitAndRedraw = useCallback(
    async (winRecordId: number, requireCurrentlyOnline: boolean) => {
      const replacement = await requestJson<WinnerAdmin>('/api/v1/admin/raffle/forfeit-redraw', {
        method: 'POST',
        body: JSON.stringify({
          win_record_id: winRecordId,
          require_currently_online: requireCurrentlyOnline,
        }),
      })
      setLastDrawnWinners([replacement])
      await onStateChanged()
      return replacement
    },
    [onStateChanged],
  )

  const redeemTicketCode = useCallback(
    async (code: string) => {
      const redeemed = await requestJson<WinnerAdmin>('/api/v1/admin/raffle/redeem', {
        method: 'POST',
        body: JSON.stringify({ redemption_code: code }),
      })
      await onStateChanged()
      return redeemed
    },
    [onStateChanged],
  )

  return {
    drawing,
    lastDrawnWinners,
    createPrize,
    updatePrize,
    deletePrize,
    resetPrize,
    resetAllRaffle,
    executeDraw,
    forfeitAndRedraw,
    redeemTicketCode,
  }
}
