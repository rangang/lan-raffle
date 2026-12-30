export type ScenePreset = 'annual_party' | 'campus_event' | 'store_promo'
export type JoinMode = 'open' | 'whitelist_or_apply' | 'manual_review'
export type CampType = 'red' | 'blue'
export type ReviewStatus = 'pre_imported' | 'pending' | 'approved' | 'rejected'
export type VisualTheme =
  | 'sphere_3d'
  | 'helix_3d'
  | 'grid_3d'
  | 'slot_machine'
  | 'marquee_grid'
  | 'lucky_wheel'
export type StageVisualMode = 'auto' | VisualTheme | 'countdown'

export type CountdownMode = 'target_time' | 'duration'
export type CountdownStatus = 'idle' | 'running' | 'paused' | 'celebrating'
export type CountdownAction = 'start' | 'pause' | 'resume' | 'reset' | 'celebrate'

export interface CountdownState {
  mode: CountdownMode
  status: CountdownStatus
  title: string
  subtitle: string
  celebration_title: string
  celebration_subtitle: string
  duration_sec: number
  remaining_ms: number
  target_timestamp_ms?: number | null
  end_at_ms?: number | null
  server_now_ms: number
}

export interface CountdownUpdatePayload {
  mode?: CountdownMode
  title?: string
  subtitle?: string
  celebration_title?: string
  celebration_subtitle?: string
  duration_sec?: number
  target_timestamp_ms?: number | null
}

export interface StageControlState {
  visual_mode: StageVisualMode
  show_qr: boolean
  show_prize_badge: boolean
  show_participant_count: boolean
  show_draw_button: boolean
  bgm_playing: boolean
  master_muted: boolean
  bgm_volume: number
  fanfare_volume: number
  sfx_volume: number
  countdown: CountdownState
}

export interface StageControlUpdatePayload {
  visual_mode?: StageVisualMode
  show_qr?: boolean
  show_prize_badge?: boolean
  show_participant_count?: boolean
  show_draw_button?: boolean
  bgm_playing?: boolean
  master_muted?: boolean
  bgm_volume?: number
  fanfare_volume?: number
  sfx_volume?: number
  dismiss_spotlight?: boolean
  countdown?: CountdownUpdatePayload
  countdown_action?: CountdownAction
}
export type ActiveGameType =
  | 'idle'
  | 'survivor_quiz'
  | 'tug_of_war'
  | 'barrage_lucky_bag'
  | 'cash_rush'
  | 'majority_vote'
  | 'mosaic_reveal'

export interface NetworkInterfaceInfo {
  name: string
  ip: string
  netmask: string
  cidr_prefix: number
  usable_hosts: number
  is_wireless: boolean
}

export interface NetworkHealthReport {
  interfaces: NetworkInterfaceInfo[]
  selected_ip: string
  join_url: string
  warnings: string[]
}

export interface CustomBrandingConfig {
  subtitle: string
  logo_url?: string | null
  stage_bg_url?: string | null
  stage_bg_opacity: number
  custom_primary_color?: string | null
  mobile_welcome_text: string
  qr_guide_text: string
  bgm_audio_url?: string | null
  fanfare_audio_url?: string | null
  sfx_audio_url?: string | null
  custom_blocked_words: string[]
}

export interface SessionConfig {
  id: number
  title: string
  scene_preset: ScenePreset
  join_mode: JoinMode
  has_entry_pin: boolean
  entry_pin_preview?: string | null
  expected_capacity: number
  allow_join: boolean
  preferred_ip?: string | null
  custom_config?: CustomBrandingConfig
}

export interface ParticipantPublic {
  id: number
  lucky_number: string
  display_name: string
  group_name: string
  masked_identifier: string
  camp: CampType
  review_status: ReviewStatus
  avatar_url?: string | null
  weight_bonus: number
  is_online: boolean
}

export interface ParticipantAdmin extends ParticipantPublic {
  raw_identifier: string
  source: string
}

export interface ParticipantSelfTicket {
  win_record_id: number
  prize_name: string
  reward_desc: string
  status: string
  redemption_code: string
}

export interface ParticipantMePayload {
  joined: boolean
  participant?: ParticipantPublic | null
  tickets: ParticipantSelfTicket[]
  session_title: string
  allow_join: boolean
  require_pin: boolean
  custom_config?: CustomBrandingConfig
}

export interface PrizeTierItem {
  id: number
  name: string
  reward_desc: string
  total_quota: number
  drawn_count: number
  batch_size: number
  allow_repeat_win: boolean
  target_group?: string | null
  visual_theme: VisualTheme
  sort_order: number
  image_url?: string | null
}

export interface WinnerPublic {
  win_record_id: number
  prize_tier_id: number
  prize_name: string
  reward_desc: string
  prize_image_url?: string | null
  participant_id: number
  lucky_number: string
  display_name: string
  group_name: string
  masked_identifier: string
  avatar_url?: string | null
  status: string
}

export interface WinnerAdmin extends WinnerPublic {
  redemption_code: string
}

export interface LeaderboardEntry {
  participant_id: number
  display_name: string
  group_name: string
  score: number
}

export interface BarrageItem {
  barrage_id: number
  participant_id: number
  display_name: string
  content: string
}

export interface StageGameState {
  active_game: ActiveGameType
  phase: string
  survivor_count: number
  question_prompt: string
  question_options: string[]
  revealed_answer_index?: number | null
  survivor_ids: number[]
  red_score: number
  blue_score: number
  red_top5: LeaderboardEntry[]
  blue_top5: LeaderboardEntry[]
  recent_barrages: BarrageItem[]
  frozen_winner?: BarrageItem | null
  remaining_lucky_bags: number
  option_counts: Record<number, number>
  cash_total: number
  cash_is_finals: boolean
  cash_top10: LeaderboardEntry[]
  cash_finalist_ids: number[]
  majority_prompt: string
  majority_options: string[]
  majority_counts: Record<number, number>
  majority_winning_option?: number | null
  majority_outlier_name?: string | null
  majority_outlier_option?: number | null
  majority_top5: LeaderboardEntry[]
  mosaic_prompt: string
  mosaic_puzzle_key: string
  mosaic_image_url?: string | null
  mosaic_options: string[]
  mosaic_progress: number
  mosaic_revealed_answer?: number | null
  mosaic_top5: LeaderboardEntry[]
}

export interface CompactMobileSyncFrame {
  t: 'sync'
  g: ActiveGameType
  p: string
  rid?: number
  sc: number
  oc: number
  r: number
  b: number
  lb: number
  ct?: number
  cf?: number
}

export interface BenchmarkReport {
  virtual_users: number
  total_messages: number
  duration_ms: number
  throughput_msg_per_sec: number
  p95_latency_ms: number
  rss_memory_mb: number
  fd_soft_limit: number
  passed: boolean
  notes: string[]
}

export interface AdminDashboardPayload {
  session: SessionConfig
  network: NetworkHealthReport
  roster: ParticipantAdmin[]
  prizes: PrizeTierItem[]
  winners: WinnerAdmin[]
  game: StageGameState
  stage_control?: StageControlState
  online_count: number
  snapshots: string[]
}
