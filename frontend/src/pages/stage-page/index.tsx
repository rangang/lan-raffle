import { useCallback, useEffect, useRef, useState } from 'react'
import { useGameThrottleRender } from '../../hooks/use-game-throttle-render'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { requestJson } from '../../services/api-client'
import type {
  BarrageItem,
  ParticipantPublic,
  PrizeTierItem,
  StageGameState,
  VisualTheme,
  WinnerPublic,
} from '../../types/domain'
import { LuckyWheelCanvas } from './lucky-wheel-canvas'
import { QrJoinOverlay } from './qr-join-overlay'
import { Sphere3dCanvas } from './sphere-3d-canvas'
import { StageGameArena } from './stage-game-arena'

const EMPTY_GAME: StageGameState = {
  active_game: 'idle',
  phase: 'idle',
  survivor_count: 0,
  question_prompt: '',
  question_options: [],
  survivor_ids: [],
  red_score: 0,
  blue_score: 0,
  red_top5: [],
  blue_top5: [],
  recent_barrages: [],
  remaining_lucky_bags: 0,
  option_counts: {},
}

interface StageInitResponse {
  title: string
  allow_join: boolean
  join_url: string
  participants: ParticipantPublic[]
  prizes: PrizeTierItem[]
  recent_winners: WinnerPublic[]
  game: StageGameState
}

/**
 * 扩展屏 HDMI / LED 巨幕投影主页面（仅在此路由按需加载 Three.js 引擎）
 * @returns 大屏完整视图
 */
export default function StagePage() {
  const [title, setTitle] = useState<string>('盛典现场互动大屏')
  const [joinUrl, setJoinUrl] = useState<string>('')
  const [allowJoin, setAllowJoin] = useState<boolean>(true)
  const [participants, setParticipants] = useState<ParticipantPublic[]>([])
  const [visualTheme, setVisualTheme] = useState<VisualTheme>('sphere_3d')
  const [spotlightWinners, setSpotlightWinners] = useState<WinnerPublic[]>([])
  const { renderedState: gameState, scheduleUpdate: scheduleGameUpdate } =
    useGameThrottleRender<StageGameState>(EMPTY_GAME)
  // NOTE: 使用 Ref 持有最新游戏状态，避免 handleStageWs 依赖 gameState 导致高频重创回调，并防止同帧多条弹幕互相覆盖
  const gameStateRef = useRef<StageGameState>(EMPTY_GAME)

  const updateGameState = useCallback(
    (nextState: StageGameState) => {
      gameStateRef.current = nextState
      scheduleGameUpdate(nextState)
    },
    [scheduleGameUpdate],
  )

  const fetchStageInit = useCallback(async () => {
    try {
      const data = await requestJson<StageInitResponse>('/api/v1/stage/init')
      setTitle(data.title)
      setJoinUrl(data.join_url)
      setAllowJoin(data.allow_join)
      setParticipants(data.participants)
      if (data.prizes[0]) {
        setVisualTheme(data.prizes[0].visual_theme)
      }
      updateGameState(data.game)
    } catch (error) {
      // NOTE: 避免网络闪断引发未捕获 Promise Rejection，待 WebSocket 重连后自动重新拉取
      console.error('Failed to initialize stage state:', error)
    }
  }, [updateGameState])

  useEffect(() => {
    void fetchStageInit()
  }, [fetchStageInit])

  const handleStageWs = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.type === 'game_state' && payload.state) {
        setSpotlightWinners([])
        updateGameState(payload.state as StageGameState)
      } else if (payload.type === 'raffle_winners' && Array.isArray(payload.winners)) {
        setSpotlightWinners(payload.winners as WinnerPublic[])
      } else if (payload.type === 'participant_joined' && payload.participant) {
        const incoming = payload.participant as ParticipantPublic
        setParticipants((prev) =>
          prev.some((item) => item.id === incoming.id) ? prev : [...prev, incoming],
        )
      } else if (payload.type === 'roster_refreshed' || payload.type === 'session_updated') {
        void fetchStageInit()
      } else if (payload.type === 'new_barrage' && payload.barrage) {
        const item = payload.barrage as BarrageItem
        const current = gameStateRef.current
        const existingBarrages = current.recent_barrages ?? []
        updateGameState({
          ...current,
          recent_barrages: [...existingBarrages.slice(-14), item],
        })
      }
    },
    [fetchStageInit, updateGameState],
  )

  const { connected } = useLanWebSocket({ channelPath: '/ws/stage', onMessage: handleStageWs })

  useEffect(() => {
    if (connected) {
      void fetchStageInit()
    }
  }, [connected, fetchStageInit])

  return (
    <div style={{ minHeight: '100vh', overflow: 'hidden', position: 'relative' }}>
      <header
        style={{
          height: 84,
          padding: '0 36px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--border-subtle)',
          background: 'rgba(11, 16, 32, 0.85)',
        }}
      >
        <h1 style={{ fontSize: 30, color: 'var(--accent-gold)' }}>{title}</h1>
        <div style={{ display: 'flex', gap: 12 }}>
          <button
            type="button"
            onClick={() => setSpotlightWinners([])}
            style={{ padding: '8px 14px', background: 'var(--bg-card)', color: '#fff' }}
          >
            收起开奖特写
          </button>
          <button
            type="button"
            onClick={() =>
              setVisualTheme((prev) => (prev === 'sphere_3d' ? 'lucky_wheel' : 'sphere_3d'))
            }
            style={{ padding: '8px 14px', background: 'var(--bg-card)', color: '#fff' }}
          >
            切换 3D星球 / 大转盘
          </button>
        </div>
      </header>

      {gameState.active_game !== 'idle' ? (
        <StageGameArena game={gameState} />
      ) : visualTheme === 'lucky_wheel' ? (
        <LuckyWheelCanvas participants={participants} spotlightWinners={spotlightWinners} />
      ) : (
        <Sphere3dCanvas participants={participants} spotlightWinners={spotlightWinners} />
      )}

      <QrJoinOverlay
        joinUrl={joinUrl}
        participantCount={participants.length}
        visible={allowJoin}
      />
    </div>
  )
}
