import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { MaximizeIcon, MinimizeIcon, SparkIcon, TrophyIcon, UsersIcon } from '../../components/icons'
import { ParticipantAvatar } from '../../components/participant-avatar'
import { useGameThrottleRender } from '../../hooks/use-game-throttle-render'
import { useLanWebSocket } from '../../hooks/use-lan-web-socket'
import { useStageAudio } from '../../hooks/use-stage-audio'
import { useStageFullscreen } from '../../hooks/use-stage-fullscreen'
import { ApiError, requestJson } from '../../services/api-client'
import type {
  ActiveGameType,
  BarrageItem,
  CustomBrandingConfig,
  ParticipantPublic,
  PrizeTierItem,
  StageControlState,
  StageGameState,
  VisualTheme,
  WinnerPublic,
} from '../../types/domain'
import { DEFAULT_COUNTDOWN_STATE } from '../../utils/countdown'
import {
  applyThemeSkin,
  loadSavedThemeSkin,
  subscribeThemeSkinSync,
  type ThemeSkin,
} from '../../utils/theme-skin'
import { CountdownStageCanvas } from './countdown-stage-canvas'
import { LuckyWheelCanvas } from './lucky-wheel-canvas'
import { MARQUEE_DRAW_DURATION_SEC, MarqueeGridCanvas } from './marquee-grid-canvas'
import { QrJoinOverlay } from './qr-join-overlay'
import { SLOT_DRAW_DURATION_SEC, SlotMachineCanvas } from './slot-machine-canvas'
import {
  SPHERE_DRAW_DURATION_SEC,
  Sphere3dCanvas,
  type Stage3dFormation,
} from './sphere-3d-canvas'
import { StageGameArena } from './stage-game-arena'

const DEFAULT_SUBTITLE = 'GALA LAN INTERACTIVE RAFFLE SYSTEM · STAGE LED'

const DEFAULT_STAGE_CONTROL: StageControlState = {
  visual_mode: 'auto',
  show_qr: true,
  show_prize_badge: true,
  show_participant_count: true,
  show_draw_button: true,
  bgm_playing: false,
  master_muted: true,
  bgm_volume: 0.35,
  fanfare_volume: 0.85,
  sfx_volume: 0.75,
  countdown: DEFAULT_COUNTDOWN_STATE,
}

/**
 * 判断当前大屏是否运行在本机回环或桌面端环境（仅本机允许快捷触发开奖，防止远程观众端越权）
 * @returns 是否具备本机开奖条件
 */
function isLocalStageHost(): boolean {
  if (typeof window === 'undefined') return false
  if ('__TAURI_INTERNALS__' in window) return true
  const host = window.location.hostname
  return host === '127.0.0.1' || host === 'localhost' || host === '::1' || host === '[::1]'
}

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
  stage_control?: StageControlState
}

/**
 * 扩展屏 HDMI / LED 巨幕投影纯净展示页面（仅展示必要演出信息，全部功能设置由主控台统一遥控）
 * @returns 大屏纯净展示视图
 */
export default function StagePage() {
  const [title, setTitle] = useState<string>('2026 星河盛典 · 现场互动抽奖')
  const [joinUrl, setJoinUrl] = useState<string>('')
  const [allowJoin, setAllowJoin] = useState<boolean>(true)
  const [participants, setParticipants] = useState<ParticipantPublic[]>([])
  const [prizes, setPrizes] = useState<PrizeTierItem[]>([])
  const [themeSkin, setThemeSkin] = useState<ThemeSkin>(() => loadSavedThemeSkin())
  const [spotlightWinners, setSpotlightWinners] = useState<WinnerPublic[]>([])
  const [sphereRevealed, setSphereRevealed] = useState<boolean>(false)
  const [customConfig, setCustomConfig] = useState<CustomBrandingConfig | null>(null)
  const [stageControl, setStageControl] = useState<StageControlState>(DEFAULT_STAGE_CONTROL)
  const [selectedPrizeId, setSelectedPrizeId] = useState<number | null>(null)
  const [drawing, setDrawing] = useState<boolean>(false)
  const [drawError, setDrawError] = useState<string>('')
  const [joinToasts, setJoinToasts] = useState<Array<{ toastId: number; person: ParticipantPublic }>>([])
  const { renderedState: gameState, scheduleUpdate: scheduleGameUpdate } =
    useGameThrottleRender<StageGameState>(EMPTY_GAME)

  const gameStateRef = useRef<StageGameState>(EMPTY_GAME)
  const hasConnectedOnceRef = useRef<boolean>(false)
  const prevWinnerSigRef = useRef<string>('')
  const prevActiveGameRef = useRef<ActiveGameType | null>(null)
  const stopBuildUpRef = useRef<(() => void) | null>(null)
  const drawingLockRef = useRef<boolean>(false)
  const drawErrorTimerRef = useRef<number | null>(null)
  const joinToastSeqRef = useRef<number>(0)
  const joinToastTimersRef = useRef<Set<number>>(new Set())
  const isLocalHost = useMemo(() => isLocalStageHost(), [])

  const audioSources = useMemo(
    () => ({
      bgmUrl: customConfig?.bgm_audio_url ?? null,
      fanfareUrl: customConfig?.fanfare_audio_url ?? null,
      sfxUrl: customConfig?.sfx_audio_url ?? null,
    }),
    [customConfig?.bgm_audio_url, customConfig?.fanfare_audio_url, customConfig?.sfx_audio_url],
  )

  const {
    setMasterMuted,
    setBgmVolume,
    setFanfareVolume,
    setSfxVolume,
    setAmbientRunning,
    playFanfare,
    playCueSfx,
    playCountdownTick,
    startDrawBuildUp,
  } = useStageAudio(true, audioSources)

  const { isFullscreen, toggleFullscreen } = useStageFullscreen()

  // NOTE: 将主控台下发的大屏音频遥控状态同步至本地分轨音频引擎
  useEffect(() => {
    setBgmVolume(stageControl.bgm_volume)
    setFanfareVolume(stageControl.fanfare_volume)
    setSfxVolume(stageControl.sfx_volume)
    setMasterMuted(stageControl.master_muted)
    setAmbientRunning(stageControl.bgm_playing)
  }, [
    stageControl.bgm_volume,
    stageControl.fanfare_volume,
    stageControl.sfx_volume,
    stageControl.master_muted,
    stageControl.bgm_playing,
    setBgmVolume,
    setFanfareVolume,
    setSfxVolume,
    setMasterMuted,
    setAmbientRunning,
  ])

  useEffect(() => {
    const initialSkin = loadSavedThemeSkin()
    applyThemeSkin(initialSkin)
    setThemeSkin(initialSkin)
    return subscribeThemeSkinSync((nextSkin) => {
      setThemeSkin(nextSkin)
    })
  }, [])

  const remainingPrizes = useMemo(
    () => prizes.filter((p) => p.drawn_count < p.total_quota),
    [prizes],
  )

  const activePrize = useMemo(() => {
    if (remainingPrizes.length > 0) {
      const matched = remainingPrizes.find((p) => p.id === selectedPrizeId)
      return matched ?? remainingPrizes[0]
    }
    return prizes[0] ?? null
  }, [prizes, remainingPrizes, selectedPrizeId])

  const canStageDraw = isLocalHost && stageControl.show_draw_button
  const hasDrawablePrize = Boolean(activePrize && activePrize.drawn_count < activePrize.total_quota)

  const handleCyclePrize = useCallback(
    (delta: number) => {
      if (remainingPrizes.length <= 1 || !activePrize) return
      const currentIdx = remainingPrizes.findIndex((p) => p.id === activePrize.id)
      const nextIdx =
        ((currentIdx < 0 ? 0 : currentIdx) + delta + remainingPrizes.length) %
        remainingPrizes.length
      setSelectedPrizeId(remainingPrizes[nextIdx].id)
    },
    [remainingPrizes, activePrize],
  )

  const isCountdownMode = stageControl.visual_mode === 'countdown'
  const isPureCountdownStage = isCountdownMode && gameState.active_game === 'idle'

  const effectiveVisualTheme: VisualTheme = useMemo(() => {
    if (stageControl.visual_mode !== 'auto' && stageControl.visual_mode !== 'countdown') {
      return stageControl.visual_mode
    }
    return activePrize?.visual_theme ?? 'sphere_3d'
  }, [stageControl.visual_mode, activePrize?.visual_theme])

  const is3dVisualTheme =
    effectiveVisualTheme === 'sphere_3d' ||
    effectiveVisualTheme === 'helix_3d' ||
    effectiveVisualTheme === 'grid_3d'

  const hasBuildUpReveal =
    is3dVisualTheme ||
    effectiveVisualTheme === 'slot_machine' ||
    effectiveVisualTheme === 'marquee_grid'

  const isStageSpinning =
    hasBuildUpReveal && spotlightWinners.length > 0 && !sphereRevealed

  useEffect(() => {
    const winnerSig = spotlightWinners.map((w) => w.win_record_id).join(',')
    if (!winnerSig) {
      // NOTE: 中奖特写被收起或重置时立即终止尚未播完的开奖蓄力音效
      stopBuildUpRef.current?.()
      stopBuildUpRef.current = null
      prevWinnerSigRef.current = ''
      setSphereRevealed(false)
      return
    }
    if (winnerSig !== prevWinnerSigRef.current) {
      stopBuildUpRef.current?.()
      stopBuildUpRef.current = null
      if (hasBuildUpReveal) {
        setSphereRevealed(false)
        // NOTE: 按不同大屏舞台的开奖演出时长播放蓄力节奏音效，定格揭晓瞬间由 onReveal 奏响中奖礼花音效
        const buildUpDuration = is3dVisualTheme
          ? SPHERE_DRAW_DURATION_SEC
          : effectiveVisualTheme === 'slot_machine'
            ? SLOT_DRAW_DURATION_SEC
            : MARQUEE_DRAW_DURATION_SEC
        stopBuildUpRef.current = startDrawBuildUp(buildUpDuration)
      } else {
        setSphereRevealed(true)
        playFanfare()
      }
    }
    prevWinnerSigRef.current = winnerSig
  }, [
    spotlightWinners,
    effectiveVisualTheme,
    hasBuildUpReveal,
    is3dVisualTheme,
    startDrawBuildUp,
    playFanfare,
  ])

  useEffect(() => {
    return () => {
      stopBuildUpRef.current?.()
      stopBuildUpRef.current = null
    }
  }, [])

  const handleSphereReveal = useCallback(() => {
    stopBuildUpRef.current?.()
    stopBuildUpRef.current = null
    setSphereRevealed(true)
    playFanfare()
  }, [playFanfare])

  useEffect(() => {
    const timers = joinToastTimersRef.current
    return () => {
      if (drawErrorTimerRef.current !== null) {
        window.clearTimeout(drawErrorTimerRef.current)
      }
      timers.forEach((timerId) => window.clearTimeout(timerId))
      timers.clear()
    }
  }, [])

  /**
   * 观众扫码入池瞬间在大屏右上角浮现迎宾头像气泡，3.8 秒后自动淡出
   */
  const pushJoinToast = useCallback((person: ParticipantPublic) => {
    joinToastSeqRef.current += 1
    const toastId = joinToastSeqRef.current
    setJoinToasts((prev) => [{ toastId, person }, ...prev].slice(0, 3))
    const timerId = window.setTimeout(() => {
      joinToastTimersRef.current.delete(timerId)
      setJoinToasts((prev) => prev.filter((item) => item.toastId !== toastId))
    }, 3800)
    joinToastTimersRef.current.add(timerId)
  }, [])

  const showTemporaryDrawError = useCallback((message: string) => {
    setDrawError(message)
    if (drawErrorTimerRef.current !== null) {
      window.clearTimeout(drawErrorTimerRef.current)
    }
    drawErrorTimerRef.current = window.setTimeout(() => {
      setDrawError('')
      drawErrorTimerRef.current = null
    }, 3500)
  }, [])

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
      if (data.stage_control) {
        setStageControl(data.stage_control)
      }
      updateGameState(data.game)
    } catch {
      // NOTE: 局域网瞬时抖动时忽略单次拉取异常，待 WebSocket 重连后自动重新同步
    }
  }, [updateGameState])

  useEffect(() => {
    void fetchStageInit()
  }, [fetchStageInit])

  /**
   * 单屏场景下在大屏直接触发当前选中奖项的权威开奖（仅限本机已鉴权环境）
   */
  const handleStageDraw = useCallback(async () => {
    if (!canStageDraw || !activePrize || activePrize.drawn_count >= activePrize.total_quota) return
    if (drawingLockRef.current) return
    drawingLockRef.current = true
    setDrawing(true)
    setDrawError('')

    const runDrawRequest = () =>
      requestJson<WinnerPublic[]>('/api/v1/admin/raffle/draw', {
        method: 'POST',
        body: JSON.stringify({
          prize_tier_id: activePrize.id,
          require_currently_online: false,
        }),
      })

    try {
      let winners: WinnerPublic[]
      try {
        winners = await runDrawRequest()
      } catch (err) {
        // NOTE: 桌面端直接打开大屏尚未握手时自动换取一次本机 HttpOnly Cookie 后重试开奖
        const isTauri = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
        if (isTauri && err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          const { invoke } = await import('@tauri-apps/api/core')
          const token = await invoke<string>('get_bootstrap_token')
          await requestJson('/api/v1/admin/bootstrap-cookie', {
            method: 'POST',
            headers: { 'X-Bootstrap-Token': token },
          })
          winners = await runDrawRequest()
        } else {
          throw err
        }
      }
      if (winners.length > 0) {
        setSpotlightWinners(winners)
      }
      await fetchStageInit()
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        showTemporaryDrawError('请先在主控台完成本机安全握手后再在大屏开奖')
      } else {
        showTemporaryDrawError(err instanceof Error ? err.message : '开奖失败，请检查奖池与奖项配置')
      }
    } finally {
      drawingLockRef.current = false
      setDrawing(false)
    }
  }, [activePrize, canStageDraw, fetchStageInit, showTemporaryDrawError])

  useEffect(() => {
    // NOTE: 保留键盘快捷键：Space 开奖/继续下一轮、Esc 收起中奖特写、左右方向键切奖项、F 切换全屏
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && spotlightWinners.length > 0) {
        setSpotlightWinners([])
      } else if (
        (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
        canStageDraw &&
        !isCountdownMode &&
        gameState.active_game === 'idle' &&
        spotlightWinners.length === 0 &&
        !isStageSpinning &&
        remainingPrizes.length > 1
      ) {
        event.preventDefault()
        handleCyclePrize(event.key === 'ArrowLeft' ? -1 : 1)
      } else if (
        event.code === 'Space' &&
        !event.repeat &&
        canStageDraw &&
        !isCountdownMode &&
        gameState.active_game === 'idle'
      ) {
        event.preventDefault()
        if (isStageSpinning) {
          return
        }
        if (spotlightWinners.length > 0) {
          setSpotlightWinners([])
        } else if (hasDrawablePrize) {
          void handleStageDraw()
        }
      } else if (
        (event.key === 'f' || event.key === 'F') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        void toggleFullscreen()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [
    canStageDraw,
    gameState.active_game,
    handleCyclePrize,
    handleStageDraw,
    hasDrawablePrize,
    isCountdownMode,
    isStageSpinning,
    remainingPrizes.length,
    spotlightWinners.length,
    toggleFullscreen,
  ])

  const handleStageWs = useCallback(
    (payload: Record<string, unknown>) => {
      if (payload.type === 'game_state' && payload.state) {
        setSpotlightWinners([])
        updateGameState(payload.state as StageGameState)
      } else if (payload.type === 'raffle_winners' && Array.isArray(payload.winners)) {
        setSpotlightWinners(payload.winners as WinnerPublic[])
      } else if (payload.type === 'stage_control') {
        if (payload.control) {
          setStageControl(payload.control as StageControlState)
        }
        if (payload.dismiss_spotlight === true) {
          setSpotlightWinners([])
        }
      } else if (payload.type === 'participant_joined' && payload.participant) {
        const incoming = payload.participant as ParticipantPublic
        setParticipants((prev) => {
          if (prev.some((item) => item.id === incoming.id)) return prev
          pushJoinToast(incoming)
          return [...prev, incoming]
        })
      } else if (payload.type === 'participant_updated' && payload.participant) {
        const updated = payload.participant as ParticipantPublic
        setParticipants((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item)),
        )
      } else if (payload.type === 'roster_refreshed' || payload.type === 'session_updated') {
        if (payload.dismiss_spotlight === true) {
          setSpotlightWinners([])
        }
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

  // NOTE: 仅在导播自定义了非默认副标题时展示，避免出厂英文模板字样占据顶栏空间
  const customSubtitle = useMemo(() => {
    const raw = customConfig?.subtitle?.trim() || ''
    if (!raw || raw === DEFAULT_SUBTITLE) return ''
    return raw
  }, [customConfig?.subtitle])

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

      {/* 极简顶栏（倒计时纯净模式下隐藏；三列网格保证居中不重叠） */}
      {!isPureCountdownStage && (
      <header
        className="stage-header"
        onDoubleClick={() => void toggleFullscreen()}
        style={{
          height: 82,
          padding: '0 36px',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto minmax(0, 1fr)',
          alignItems: 'center',
          gap: 16,
          borderBottom: '1px solid var(--outline-variant)',
          background: 'linear-gradient(180deg, var(--surface-glass-deep) 0%, transparent 100%)',
          position: 'relative',
          zIndex: 20,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, justifySelf: 'start' }}>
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
                flexShrink: 0,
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
                flexShrink: 0,
              }}
            >
              <SparkIcon size={20} />
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <h1
              style={{
                fontSize: 24,
                fontWeight: 700,
                letterSpacing: 1,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {title}
            </h1>
            {customSubtitle && (
              <div
                style={{
                  fontSize: 12,
                  color: 'var(--on-surface-variant)',
                  letterSpacing: 1,
                  marginTop: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {customSubtitle}
              </div>
            )}
          </div>
        </div>

        {/* 当前抽取奖项（融入顶栏居中无边框展示，切换箭头仅在鼠标悬停顶栏时显现） */}
        <div style={{ justifySelf: 'center', minWidth: 0 }}>
          {stageControl.show_prize_badge &&
            !isCountdownMode &&
            gameState.active_game === 'idle' &&
            activePrize &&
            spotlightWinners.length === 0 && (
              <div className="stage-header-prize">
                {canStageDraw && remainingPrizes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCyclePrize(-1)}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="btn btn-ghost stage-header-prize-nav"
                    style={{ borderRadius: 999, width: 28, height: 28, padding: 0, fontSize: 18 }}
                    title="切换上一个奖项（方向键 ←）"
                    aria-label="切换上一个奖项"
                  >
                    ‹
                  </button>
                )}
                <span
                  style={{
                    color: 'var(--primary)',
                    display: 'inline-flex',
                    flexShrink: 0,
                    filter: 'drop-shadow(0 0 8px color-mix(in srgb, var(--primary) 45%, transparent))',
                  }}
                >
                  <TrophyIcon size={17} />
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'baseline',
                    gap: 8,
                    whiteSpace: 'nowrap',
                    textShadow: '0 0 18px color-mix(in srgb, var(--primary) 28%, transparent)',
                  }}
                >
                  <span
                    className="champagne-text"
                    style={{ fontSize: 18, fontWeight: 700, letterSpacing: 0.8 }}
                  >
                    {activePrize.name}
                  </span>
                  {activePrize.reward_desc && (
                    <>
                      <span style={{ color: 'var(--on-surface-variant)', opacity: 0.6 }}>·</span>
                      <span style={{ fontSize: 16, fontWeight: 600, color: 'var(--on-surface)' }}>
                        {activePrize.reward_desc}
                      </span>
                    </>
                  )}
                  <span
                    className="mono"
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: 'var(--on-surface-variant)',
                    }}
                  >
                    ({activePrize.drawn_count}/{activePrize.total_quota})
                  </span>
                </span>
                {canStageDraw && remainingPrizes.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleCyclePrize(1)}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className="btn btn-ghost stage-header-prize-nav"
                    style={{ borderRadius: 999, width: 28, height: 28, padding: 0, fontSize: 18 }}
                    title="切换下一个奖项（方向键 →）"
                    aria-label="切换下一个奖项"
                  >
                    ›
                  </button>
                )}
              </div>
            )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, justifySelf: 'end' }}>
          {stageControl.show_participant_count && (
            <div className="pill-badge tnum" style={{ padding: '7px 16px' }}>
              <UsersIcon size={15} />
              <span>已入池</span>
              <strong className="mono" style={{ color: 'var(--on-surface)', fontSize: 15 }}>
                {participants.length} 人
              </strong>
            </div>
          )}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={`btn ${isFullscreen ? 'btn-primary' : 'btn-secondary'}`}
            style={{ borderRadius: 999, width: 34, height: 34, padding: 0 }}
            title={isFullscreen ? '退出全屏' : '全屏显示'}
            aria-label={isFullscreen ? '退出全屏' : '全屏显示'}
            aria-pressed={isFullscreen}
          >
            {isFullscreen ? <MinimizeIcon size={15} /> : <MaximizeIcon size={15} />}
          </button>
        </div>
      </header>
      )}

      {/* 中央主舞台 */}
      <div
        style={{ position: 'relative', zIndex: 2 }}
        onDoubleClick={isPureCountdownStage ? () => void toggleFullscreen() : undefined}
      >
        {gameState.active_game !== 'idle' ? (
          <StageGameArena game={gameState} />
        ) : isCountdownMode ? (
          <CountdownStageCanvas
            countdown={stageControl.countdown ?? DEFAULT_COUNTDOWN_STATE}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
            onTick={playCountdownTick}
            onCelebrate={playFanfare}
          />
        ) : effectiveVisualTheme === 'lucky_wheel' ? (
          <LuckyWheelCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
          />
        ) : effectiveVisualTheme === 'slot_machine' ? (
          <SlotMachineCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
            onReveal={handleSphereReveal}
          />
        ) : effectiveVisualTheme === 'marquee_grid' ? (
          <MarqueeGridCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
            onReveal={handleSphereReveal}
          />
        ) : (
          <Sphere3dCanvas
            participants={participants}
            spotlightWinners={spotlightWinners}
            formation={effectiveVisualTheme as Stage3dFormation}
            themeSkin={themeSkin}
            customPrimaryColor={customConfig?.custom_primary_color}
            onReveal={handleSphereReveal}
          />
        )}
      </div>

      {/* 单屏快捷开奖主按钮（仅本机且主控台允许时展示；开奖蓄力及倒计时期间隐藏以避免串台） */}
      {canStageDraw &&
        !isCountdownMode &&
        gameState.active_game === 'idle' &&
        !isStageSpinning &&
        (spotlightWinners.length > 0 || hasDrawablePrize) && (
        <div
          style={{
            position: 'fixed',
            bottom: 28,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 32,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 8,
          }}
        >
          {drawError && (
            <div
              className="pill-badge"
              style={{
                padding: '6px 14px',
                fontSize: 12,
                color: '#fda4af',
                borderColor: 'rgba(244, 63, 94, 0.48)',
                background: 'rgba(38, 11, 18, 0.92)',
              }}
            >
              {drawError}
            </div>
          )}
          {spotlightWinners.length > 0 ? (
            <button
              type="button"
              onClick={() => setSpotlightWinners([])}
              className="btn btn-secondary"
              style={{
                borderRadius: 999,
                padding: '10px 28px',
                fontSize: 14,
                fontWeight: 700,
                boxShadow: '0 8px 24px rgba(0, 0, 0, 0.35)',
              }}
            >
              继续下一轮
            </button>
          ) : (
            <button
              type="button"
              disabled={drawing}
              onClick={() => void handleStageDraw()}
              className="btn btn-primary"
              style={{
                borderRadius: 999,
                padding: '12px 36px',
                fontSize: 16,
                fontWeight: 800,
                letterSpacing: 1.5,
                boxShadow: '0 10px 30px color-mix(in srgb, var(--primary) 32%, transparent)',
              }}
              title="点击或按空格键开奖"
            >
              {drawing ? '正在开奖...' : '开始抽奖'}
            </button>
          )}
        </div>
      )}

      {/* 仅在断线重连异常时显示极简状态提示，正常在线时不展示运维遥测 */}
      {!connected && hasConnectedOnceRef.current && (
        <div
          className="pill-badge"
          style={{
            position: 'fixed',
            left: 24,
            bottom: 20,
            zIndex: 20,
            padding: '5px 12px',
            fontSize: 11,
            opacity: 0.78,
          }}
        >
          正在重新同步大屏...
        </div>
      )}

      <QrJoinOverlay
        joinUrl={joinUrl}
        visible={allowJoin && stageControl.show_qr && !isPureCountdownStage}
        guideText={customConfig?.qr_guide_text}
      />

      {/* 新成员扫码入池实时头像上墙迎宾气泡（倒计时纯净模式下隐藏） */}
      {joinToasts.length > 0 && !isPureCountdownStage && (
        <div
          aria-live="polite"
          style={{
            position: 'fixed',
            top: 98,
            right: 28,
            zIndex: 28,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            pointerEvents: 'none',
          }}
        >
          {joinToasts.map(({ toastId, person }) => (
            <div
              key={toastId}
              className="velvet-rim-card"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '9px 18px 9px 10px',
                borderRadius: 999,
                borderColor: 'var(--primary)',
                boxShadow:
                  '0 10px 28px rgba(0, 0, 0, 0.45), 0 0 22px color-mix(in srgb, var(--primary) 26%, transparent)',
                animation: 'stage-join-pop 0.42s cubic-bezier(0.22, 1, 0.36, 1) both',
              }}
            >
              <ParticipantAvatar
                displayName={person.display_name}
                avatarUrl={person.avatar_url}
                seed={`${person.lucky_number}-${person.display_name}`}
                size={44}
                ringColor="var(--accent-gold)"
                ringWidth={2.5}
                glow
              />
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: 15, letterSpacing: 0.5 }}>{person.display_name}</strong>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--accent-gold)' }}>
                    {person.lucky_number}
                  </span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                  {person.group_name ? `${person.group_name} · ` : ''}已加入奖池
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
