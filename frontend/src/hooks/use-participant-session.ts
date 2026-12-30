import { useCallback, useEffect, useState } from 'react'
import { requestJson } from '../services/api-client'
import type { ParticipantMePayload, ParticipantSelfTicket } from '../types/domain'

/**
 * 管理手机端持久化入池资格恢复（防息屏锁屏误踢）、主动申请提交与个人中奖券列表
 * @returns 参与者会话状态与入池动作方法
 */
export function useParticipantSession() {
  const [sessionState, setSessionState] = useState<ParticipantMePayload | null>(null)
  const [loading, setLoading] = useState<boolean>(true)
  const [errorMsg, setErrorMsg] = useState<string>('')

  const refreshMe = useCallback(async () => {
    try {
      const data = await requestJson<ParticipantMePayload>('/api/v1/participant/me')
      setSessionState(data)
      setErrorMsg('')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '网络请求失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refreshMe()
    // NOTE: 手机从息屏锁屏唤醒回到前台时主动同步一次最新审核与开奖凭证
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshMe()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    return () => document.removeEventListener('visibilitychange', handleVisibility)
  }, [refreshMe])

  const submitJoinApplication = useCallback(
    async (input: {
      display_name: string
      group_name: string
      identifier_code: string
      entry_pin?: string
      avatar_url?: string | null
    }) => {
      setErrorMsg('')
      const res = await requestJson<ParticipantMePayload>('/api/v1/participant/apply', {
        method: 'POST',
        body: JSON.stringify(input),
      })
      setSessionState(res)
    },
    [],
  )

  const updateSelfProfile = useCallback(
    async (input: {
      display_name?: string
      group_name?: string
      avatar_url?: string | null
    }) => {
      setErrorMsg('')
      const res = await requestJson<ParticipantMePayload>('/api/v1/participant/me', {
        method: 'PATCH',
        body: JSON.stringify(input),
      })
      setSessionState(res)
    },
    [],
  )

  const appendTicket = useCallback((ticket: ParticipantSelfTicket) => {
    setSessionState((prev) => {
      if (!prev) return prev
      const exists = prev.tickets.some((item) => item.win_record_id === ticket.win_record_id)
      if (exists) return prev
      return { ...prev, tickets: [ticket, ...prev.tickets] }
    })
  }, [])

  /**
   * 实时响应后端核销单播，原地将对应中奖券状态翻转为已核销
   * @param winRecordId 中奖记录 ID
   */
  const markTicketRedeemed = useCallback((winRecordId: number) => {
    setSessionState((prev) => {
      if (!prev) return prev
      const exists = prev.tickets.some((item) => item.win_record_id === winRecordId)
      if (!exists) return prev
      return {
        ...prev,
        tickets: prev.tickets.map((item) =>
          item.win_record_id === winRecordId ? { ...item, status: 'redeemed' } : item,
        ),
      }
    })
  }, [])

  return {
    sessionState,
    loading,
    errorMsg,
    refreshMe,
    submitJoinApplication,
    updateSelfProfile,
    appendTicket,
    markTicketRedeemed,
  }
}
