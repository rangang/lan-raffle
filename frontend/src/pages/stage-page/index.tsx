import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LanIcon, SparkIcon, TrophyIcon, UsersIcon } from '../../components/icons'
import { useGameThrottleRender } from '../../hooks/use-game-throttle-render'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { useStageAudio } from '../../hooks/use-stage-audio'
import { requestJson } from '../../services/api-client'
import type {
  ActiveGameType,
  BarrageItem,
  CustomBrandingConfig,
  ParticipantPublic,
  PrizeTierItem,
  StageGameState,
  VisualTheme,
  WinnerPublic,
} from '../../types/domain'
import {
  applyThemeSkin,
  loadSavedThemeSkin,
  subscribeThemeSkinSync,
  type ThemeSkin,
} from '../../utils/theme-skin'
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
  cash_total: 0,
  cash_is_finals: false,
  cash_top10: [],
  cash_finalist_ids: [],
  majority_prompt: '',
  majority_options: [],
  majority_counts: {},
  majority_top5: [],
  mosaic_prompt: '',
  mosaic_puzzle_key: 'coffee',
  mosaic_image_url: null,
  mosaic_options: [],
  mosaic_progress: 0,
  mosaic_top5: [],
}

interface StageInitResponse {
  title: string
  allow_join: boolean
  join_url: string
  participants: ParticipantPublic[]
  prizes: PrizeTierItem[]
  recent_winners: WinnerPublic[]
  game: StageGameState
  custom_config?: CustomBrandingConfig
}

/**
 * 扩展屏 HDMI / LED 巨幕投影主页面（采用 Stitch 变体 B 绛红丝绒·摩登晚宴视觉体系，仅在此路由按需加载 Three.js 与 GSAP）
 * @returns 大屏完整视图
 */
export default function StagePage() {
  const [title, setTitle] = useState<string>('2026 星河盛典 · 现场互动抽奖')
  const [joinUrl, setJoinUrl] = useState<string>('')
  const [allowJoin, setAllowJoin] = useState<boolean>(true)
  const [participants, setParticipants] = useState<ParticipantPublic[]>([])
  const [prizes, setPrizes] = useState<PrizeTierItem[]>([])
  const [visualTheme, setVisualTheme] = useState<VisualTheme>('sphere_3d')
  const [themeSkin, setThemeSkin] = useState<ThemeSkin>(() => loadSavedThemeSkin())
  const [spotlightWinners, setSpotlightWinners] = useState<WinnerPublic[]>([])
  const [customConfig, setCustomConfig] = useState<CustomBrandingConfig | null>(null)
  const { renderedState: gameState, scheduleUpdate: scheduleGameUpdate } =
    useGameThrottleRender<StageGameState>(EMPTY_GAME)

  const gameStateRef = useRef<StageGameState>(EMPTY_GAME)
  const hasConnectedOnceRef = useRef<boolean>(false)
  const prevWinnerSigRef = useRef<string>('')
  const prevActiveGameRef = useRef<ActiveGameType | null>(null)
  const userLockedThemeRef = useRef<boolean>(false)
  const lastSyncedPrizeIdRef = useRef<number | null>(null)

  const audioSources = useMemo(
    () => ({
      bgmUrl: customConfig?.bgm_audio_url ?? null,
      fanfareUrl: customConfig?.fanfare_audio_url ?? null,
      sfxUrl: customConfig?.sfx_audio_url ?? null,
    }),
    [customConfig?.bgm_audio_url, customConfig?.fanfare_audio_url, customConfig?.sfx_audio_url],
  )

  const {
    masterMuted,
    ambientRunning,
    setMasterMuted,
    toggleMasterMuted,
    toggleAmbientPulse,
    playFanfare,
    playCueSfx,
  } = useStageAudio(true, audioSources)

  const handleToggleBgm = useCallback(() => {
    // NOTE: 主持人主动开启背景音乐时同步解除静音，避免首开无声的现场困惑
    if (!ambientRunning && masterMuted) {
      setMasterMuted(false)
    }
    toggleAmbientPulse()
  }, [ambientRunning, masterMuted, setMasterMuted, toggleAmbientPulse])

  useEffect(() => {
    const initialSkin = loadSavedThemeSkin()
    applyThemeSkin(initialSkin)
    setThemeSkin(initialSkin)
    return subscribeThemeSkinSync((nextSkin) => {
      setThemeSkin(nextSkin)
    })
  }, [])

  useEffect(() => {
    const winnerSig = spotlightWinners.map((w) => w.win_record_id).join(',')
    if (winnerSig && winnerSig !== prevWinnerSigRef.current) {
      playFanfare()
    }
    prevWinnerSigRef.current = winnerSig
  }, [spotlightWinners, playFanfare])

  useEffect(() => {
    // NOTE: 主持人按下 Esc 键时快捷关闭当前中奖名单浮层，方便快速回到星河主舞台
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && spotlightWinners.length > 0) {
        setSpotlightWinners([])
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [spotlightWinners.length])

  useEffect(() => {
    if (prevActiveGameRef.current === null) {
      prevActiveGameRef.current = gameState.active_game
      return
    }
    if (prevActiveGameRef.current !== gameState.active_game) {
      prevActiveGameRef.current = gameState.active_game
      playCueSfx('switch')
    }
  }, [gameState.active_game, playCueSfx])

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
      setPrizes(data.prizes)
      setCustomConfig(data.custom_config ?? null)
      const nextActivePrize =
        data.prizes.find((p) => p.drawn_count < p.total_quota) ?? data.prizes[0] ?? null
      // NOTE: 仅在首次初始化或切换至新奖项且主持人未手动锁定大屏模式时同步视觉主题，防止 session_updated/roster_refreshed 覆写手动选择
      if (nextActivePrize) {
        const isFirstSync = lastSyncedPrizeIdRef.current === null
        const prizeChanged = nextActivePrize.id !== lastSyncedPrizeIdRef.current
        if (isFirstSync || (prizeChanged && !userLockedThemeRef.current)) {
          setVisualTheme(nextActivePrize.visual_theme)
        }
        lastSyncedPrizeIdRef.current = nextActivePrize.id
      }
      updateGameState(data.game)
    } catch {
      // NOTE: 局域网瞬时抖动时忽略单次拉取异常，待 WebSocket 重连后自动重新同步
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
        updateGameState({
          ...current,
          recent_barrages: [...(current.recent_barrages ?? []).slice(-14), item],
        })
      }
    },
    [fetchStageInit, updateGameState],
  )

  const { connected } = useLanWebSocket({ channelPath: '/ws/stage', onMessage: handleStageWs })

  useEffect(() => {
    if (connected) {
      if (hasConnectedOnceRef.current) {
        void fetchStageInit()
      }
      hasConnectedOnceRef.current = true
    }
  }, [connected, fetchStageInit])

  const activePrize = useMemo(
    () => prizes.find((p) => p.drawn_count < p.total_quota) ?? prizes[0] ?? null,
    [prizes],
  )
  const onlineCount = useMemo(
    () => participants.filter((p) => p.is_online).length,
    [participants],
  )

  const stageRootStyle = useMemo<CSSProperties>(() => {
    const baseStyle: CSSProperties & Record<string, string | number | undefined> = {
      minHeight: '100vh',
      overflow: 'hidden',
      position: 'relative',
    }
    if (customConfig?.custom_primary_color?.trim()) {
      baseStyle['--primary'] = customConfig.custom_primary_color.trim()
    }
    return baseStyle
  }, [customConfig?.custom_primary_color])

  const stageBgOpacity = Math.max(0, Math.min(0.95, customConfig?.stage_bg_opacity ?? 0.55))

  return (
    <div className="stage-spotlight" style={stageRootStyle}>
      {/* 全屏自定义大屏背景图与可调暗幕遮罩层 */}
      {customConfig?.stage_bg_url && (
        <div
          aria-hidden="true"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 0,
            pointerEvents: 'none',
          }}
        >
          <img
            src={customConfig.stage_bg_url}
            alt=""
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: `rgba(16, 6, 9, ${stageBgOpacity})`,
            }}
          />
        </div>
      )}

      {/* 顶栏 HUD（还原 Stitch Variant B 结构） */}
      <header
        style={{
          height: 82,
          padding: '0 36px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          borderBottom: '1px solid var(--outline-variant)',
          background: 'linear-gradient(180deg, var(--surface-glass-deep) 0%, transparent 100%)',
          position: 'relative',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {customConfig?.logo_url ? (
            <img
              src={customConfig.logo_url}
              alt="品牌徽标"
              style={{
                width: 42,
                height: 42,
                borderRadius: 10,
                objectFit: 'cover',
                border: '1px solid rgba(243, 198, 182, 0.45)',
              }}
            />
          ) : (
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: 'var(--secondary-container)',
                border: '1px solid rgba(243, 198, 182, 0.45)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--primary)',
              }}
            >
              <SparkIcon size={20} />
            </div>
          )}
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: 1 }}>{title}</h1>
            <div className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)', letterSpacing: 1.5 }}>
              {customConfig?.subtitle?.trim() || 'GALA LAN INTERACTIVE RAFFLE SYSTEM · STAGE LED'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="pill-badge tnum" style={{ padding: '7px 16px' }}>
            <UsersIcon size={15} />
            <span>已入池</span>
            <strong className="mono" style={{ color: 'var(--on-surface)', fontSize: 15 }}>
              {participants.length} 人
            </strong>
          </div>
          <div
            className="pill-badge tnum"
            style={{ padding: '7px 16px', borderColor: 'rgba(74, 222, 128, 0.32)' }}
          >
            <span className="live-dot" />
            <span>实时在线</span>
            <strong className="mono" style={{ color: 'var(--success)', fontSize: 15 }}>
              {onlineCount} 人
            </strong>
          </div>
          <button
            type="button"
            onClick={handleToggleBgm}
            className={`btn ${ambientRunning ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: 999, padding: '7px 14px', fontSize: 12 }}
            aria-pressed={ambientRunning}
          >
            {ambientRunning ? '背景音乐：播放中' : '背景音乐：开启'}
          </button>
          <button
            type="button"
            onClick={toggleMasterMuted}
            className={`btn ${masterMuted ? 'btn-secondary' : 'btn-primary'}`}
            style={{ borderRadius: 999, padding: '7px 14px', fontSize: 12 }}
            aria-pressed={!masterMuted}
          >
            {masterMuted ? '音效：已静音' : '音效：已开启'}
          </button>
        </div>
      </header>

      {/* 当前抽取奖项皇冠徽章 */}
      {gameState.active_game === 'idle' && activePrize && spotlightWinners.length === 0 && (
        <div
          style={{
            position: 'absolute',
            top: 98,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 18,
          }}
        >
          <div
            className="velvet-rim-card"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 22px',
              borderRadius: 999,
            }}
          >
            <span style={{ color: 'var(--primary)', display: 'inline-flex' }}>
              <TrophyIcon size={17} />
            </span>
            <span style={{ fontSize: 13, color: 'var(--primary)', fontWeight: 600 }}>当前抽取</span>
            <span style={{ width: 1, height: 14, background: 'var(--outline-variant)' }} />
            {activePrize.image_url && (
              <img
                src={activePrize.image_url}
                alt={activePrize.name}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  objectFit: 'cover',
                  border: '1px solid rgba(243, 198, 182, 0.48)',
                }}
              />
            )}
            <span style={{ fontSize: 16, fontWeight: 700 }}>
              {activePrize.name}
              {activePrize.reward_desc ? ` · ${activePrize.reward_desc}` : ''} ({activePrize.drawn_count}/
              {activePrize.total_quota})
            </span>
          </div>
        </div>
      )}

      {/* 中央主舞台 */}
      <div style={{ position: 'relative', zIndex: 2 }}>
        {gameState.active_game !== 'idle' ? (
          <StageGameArena game={gameState} />
        ) : visualTheme === 'lucky_wheel' ? (
          <LuckyWheelCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
          />
        ) : (
          <Sphere3dCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
            onDismissSpotlight={() => setSpotlightWinners([])}
          />
        )}
      </div>

      {/* 左下角局域网同步遥测 + 中央底部悬浮控制条 */}
      <div
        className="pill-badge mono"
        style={{ position: 'fixed', left: 28, bottom: 24, zIndex: 20, padding: '7px 14px' }}
      >
        <LanIcon size={14} />
        <span>{connected ? 'LAN SYNC · LIVE' : 'LAN SYNC · RECONNECTING'}</span>
      </div>

      {gameState.active_game === 'idle' && (
        <div
          className="velvet-surface"
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 20,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: 6,
            borderRadius: 999,
          }}
        >
          <button
            type="button"
            className={`btn ${visualTheme === 'sphere_3d' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 999, padding: '7px 18px' }}
            onClick={() => {
              userLockedThemeRef.current = true
              setVisualTheme('sphere_3d')
            }}
          >
            3D 星河球体
          </button>
          <button
            type="button"
            className={`btn ${visualTheme === 'lucky_wheel' ? 'btn-primary' : 'btn-ghost'}`}
            style={{ borderRadius: 999, padding: '7px 18px' }}
            onClick={() => {
              userLockedThemeRef.current = true
              setVisualTheme('lucky_wheel')
            }}
          >
            幸运大转盘
          </button>
          {spotlightWinners.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary"
              style={{ borderRadius: 999, padding: '7px 16px' }}
              onClick={() => setSpotlightWinners([])}
            >
              收起中奖特写
            </button>
          )}
        </div>
      )}

      <QrJoinOverlay
        joinUrl={joinUrl}
        participantCount={participants.length}
        visible={allowJoin}
        guideText={customConfig?.qr_guide_text}
      />
    </div>
  )
}
