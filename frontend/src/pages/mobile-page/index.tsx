import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ParticipantAvatar } from '../../components/participant-avatar'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { useParticipantSession } from '../../hooks/use-participant-session'
import type { CompactMobileSyncFrame, ParticipantSelfTicket } from '../../types/domain'
import { EditProfileModal } from './edit-profile-modal'
import { JoinApplyForm } from './join-apply-form'
import { MobileGamePad } from './mobile-game-pad'
import { WinTicketModal } from './win-ticket-modal'

const INITIAL_SYNC_FRAME: CompactMobileSyncFrame = {
  t: 'sync',
  g: 'idle',
  p: 'idle',
  sc: 0,
  oc: 2,
  r: 0,
  b: 0,
  lb: 0,
  ct: 0,
  cf: 0,
}

/**
 * 局域网手机端 H5 顶层视图（绛红丝绒视觉，严格与 Three.js / GSAP 物理分包隔离）
 * @returns 手机端交互页面
 */
export default function MobilePage() {
  const {
    sessionState,
    loading,
    errorMsg,
    refreshMe,
    submitJoinApplication,
    updateSelfProfile,
    appendTicket,
    markTicketRedeemed,
  } = useParticipantSession()
  const [syncFrame, setSyncFrame] = useState<CompactMobileSyncFrame>(INITIAL_SYNC_FRAME)
  const [bagNotice, setBagNotice] = useState<string>('')
  const [mosaicNotice, setMosaicNotice] = useState<string>('')
  const [forfeitNotice, setForfeitNotice] = useState<string>('')
  const [profileNotice, setProfileNotice] = useState<string>('')
  const [editProfileOpen, setEditProfileOpen] = useState<boolean>(false)
  const prevConnectedRef = useRef<boolean>(false)
  const profileNoticeTimerRef = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (profileNoticeTimerRef.current !== null) {
        window.clearTimeout(profileNoticeTimerRef.current)
      }
    }
  }, [])

  const handleSaveProfile = useCallback(
    async (data: { display_name: string; group_name: string; avatar_url: string | null }) => {
      await updateSelfProfile(data)
      setProfileNotice('已更新')
      if (profileNoticeTimerRef.current !== null) {
        window.clearTimeout(profileNoticeTimerRef.current)
      }
      profileNoticeTimerRef.current = window.setTimeout(() => {
        setProfileNotice('')
        profileNoticeTimerRef.current = null
      }, 2800)
    },
    [updateSelfProfile],
  )

  useEffect(() => {
    if (syncFrame.g !== 'barrage_lucky_bag') {
      setBagNotice('')
    }
  }, [syncFrame.g])

  useEffect(() => {
    // NOTE: 切离马赛克游戏或开启新一轮抢答（含连续出题 rid 递增）时重置上一轮个人得分提示
    if (syncFrame.g !== 'mosaic_reveal' || syncFrame.p === 'guessing') {
      setMosaicNotice('')
    }
  }, [syncFrame.g, syncFrame.p, syncFrame.rid])

  const handleWsMessage = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.t === 'sync') {
        setSyncFrame(payload as unknown as CompactMobileSyncFrame)
      } else if (payload.type === 'personal_win' && payload.ticket) {
        appendTicket(payload.ticket as ParticipantSelfTicket)
      } else if (payload.type === 'ticket_redeemed') {
        markTicketRedeemed(Number(payload.win_record_id))
      } else if (payload.type === 'ticket_forfeited') {
        setForfeitNotice('中奖记录已被标记为弃权')
        void refreshMe()
      } else if (payload.type === 'review_result' || payload.type === 'session_updated') {
        void refreshMe()
      } else if (payload.type === 'bag_result') {
        setBagNotice(payload.won ? '恭喜抢到幸运福袋！' : '手慢一步，继续加油！')
      } else if (payload.type === 'mosaic_result') {
        const score = Number(payload.score)
        if (Number.isFinite(score) && score > 0) {
          setMosaicNotice(`猜对了！本轮斩获 +${score} 分`)
        } else {
          setMosaicNotice('很遗憾答错了，继续加油')
        }
      }
    },
    [appendTicket, markTicketRedeemed, refreshMe],
  )

  const isJoined = Boolean(sessionState?.joined && sessionState.participant)
  const { connected, sendJson } = useLanWebSocket({
    channelPath: '/ws/participant',
    enabled: isJoined,
    onMessage: handleWsMessage,
  })

  useEffect(() => {
    // NOTE: 断线重连成功（false -> true）时主动拉取最新个人状态，防止 Wi-Fi 抖动期间错过开奖或审核结果
    if (!prevConnectedRef.current && connected) {
      void refreshMe()
    }
    prevConnectedRef.current = connected
  }, [connected, refreshMe])

  const customPrimaryStyle = useMemo<CSSProperties>(() => {
    const color = sessionState?.custom_config?.custom_primary_color?.trim()
    if (!color) return {}
    return { '--primary': color } as CSSProperties & Record<string, string>
  }, [sessionState?.custom_config?.custom_primary_color])

  if (loading) {
    return (
      <div
        className="stage-spotlight mobile-shell"
        style={{ ...customPrimaryStyle, display: 'grid', placeItems: 'center' }}
      >
        <span style={{ color: 'var(--on-surface-variant)' }}>正在连接现场主机...</span>
      </div>
    )
  }

  if (!sessionState || !sessionState.joined || !sessionState.participant) {
    return (
      <div style={customPrimaryStyle}>
        {errorMsg && (
          <div
            style={{
              maxWidth: 400,
              margin: '12px auto 0',
              padding: '10px 14px',
              borderRadius: 10,
              background: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.4)',
              color: '#fda4af',
              fontSize: 13,
              textAlign: 'center',
            }}
          >
            {errorMsg}
          </div>
        )}
        <JoinApplyForm
          sessionTitle={sessionState?.session_title || '2026 星河盛典'}
          allowJoin={sessionState?.allow_join ?? true}
          requirePin={sessionState?.require_pin ?? false}
          logoUrl={sessionState?.custom_config?.logo_url}
          welcomeText={sessionState?.custom_config?.mobile_welcome_text}
          onSubmit={submitJoinApplication}
        />
      </div>
    )
  }

  const person = sessionState.participant

  return (
    <div className="stage-spotlight mobile-shell" style={customPrimaryStyle}>
      <div
        style={{
          maxWidth: 430,
          margin: '0 auto',
          padding: '14px 16px calc(28px + env(safe-area-inset-bottom, 0px))',
        }}
      >
        {/* 顶部紧凑身份状态栏 */}
        <header
          className="velvet-surface"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '10px 14px',
            borderRadius: 14,
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              type="button"
              disabled={person.review_status === 'rejected'}
              onClick={() => setEditProfileOpen(true)}
              style={{
                padding: 0,
                border: 'none',
                background: 'transparent',
                cursor: person.review_status === 'rejected' ? 'default' : 'pointer',
                borderRadius: '50%',
                flexShrink: 0,
              }}
              aria-label="修改个人信息"
              title="点击修改头像与个人信息"
            >
              <ParticipantAvatar
                displayName={person.display_name}
                avatarUrl={person.avatar_url}
                seed={`${person.lucky_number}-${person.display_name}`}
                size={38}
                ringColor="var(--primary)"
                ringWidth={2}
              />
            </button>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {person.display_name}{' '}
                <span className="mono" style={{ color: 'var(--primary)', fontSize: 12, marginLeft: 4 }}>
                  {person.lucky_number}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                {person.group_name}
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            {person.review_status !== 'rejected' && (
              <button
                type="button"
                onClick={() => setEditProfileOpen(true)}
                className="btn btn-secondary"
                style={{
                  padding: '4px 10px',
                  fontSize: 11,
                  borderRadius: 999,
                  height: 26,
                }}
              >
                改资料
              </button>
            )}
            <span
              className="pill-badge"
              style={{
                padding: '3px 10px',
                fontSize: 11,
                color: connected ? 'var(--success)' : 'var(--danger)',
                borderColor: connected ? 'rgba(74, 222, 128, 0.35)' : 'rgba(244, 63, 94, 0.35)',
              }}
            >
              <span
                className="live-dot"
                style={{
                  width: 6,
                  height: 6,
                  background: connected ? 'var(--success)' : 'var(--danger)',
                  boxShadow: connected ? '0 0 8px var(--success)' : 'none',
                }}
              />
              {connected ? '在线' : '重连'}
            </span>
          </div>
        </header>

        {profileNotice && (
          <div
            style={{
              padding: '8px 14px',
              borderRadius: 10,
              marginBottom: 12,
              background: 'rgba(74, 222, 128, 0.14)',
              border: '1px solid rgba(74, 222, 128, 0.38)',
              color: 'var(--success)',
              fontSize: 12,
              textAlign: 'center',
            }}
          >
            {profileNotice}
          </div>
        )}

        {errorMsg && (
          <div style={{ color: 'var(--danger)', marginBottom: 12, fontSize: 13 }}>{errorMsg}</div>
        )}

        {forfeitNotice && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              padding: '10px 14px',
              borderRadius: 12,
              marginBottom: 14,
              background: 'rgba(244, 63, 94, 0.14)',
              border: '1px solid rgba(244, 63, 94, 0.4)',
              color: '#fda4af',
              fontSize: 13,
            }}
          >
            <span>{forfeitNotice}</span>
            <button
              type="button"
              onClick={() => setForfeitNotice('')}
              className="btn btn-ghost"
              style={{ padding: '2px 8px', fontSize: 12, flexShrink: 0 }}
            >
              知道了
            </button>
          </div>
        )}

        <WinTicketModal tickets={sessionState.tickets} />
        <EditProfileModal
          open={editProfileOpen}
          participant={person}
          onClose={() => setEditProfileOpen(false)}
          onSave={handleSaveProfile}
        />

        {person.review_status === 'pending' ? (
          <div
            className="velvet-rim-card"
            style={{ padding: 24, borderRadius: 16, textAlign: 'center', lineHeight: 1.6 }}
          >
            入池申请审核中，通过后自动入池
          </div>
        ) : person.review_status === 'rejected' ? (
          <div
            className="velvet-surface"
            style={{
              padding: 24,
              borderRadius: 16,
              textAlign: 'center',
              color: 'var(--danger)',
            }}
          >
            入池申请未通过
          </div>
        ) : (
          <MobileGamePad
            camp={person.camp}
            syncFrame={syncFrame}
            bagNotice={bagNotice}
            mosaicNotice={mosaicNotice}
            onSendWs={sendJson}
          />
        )}
      </div>
    </div>
  )
}
