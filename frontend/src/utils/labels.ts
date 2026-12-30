import type {
  ActiveGameType,
  CampType,
  JoinMode,
  ReviewStatus,
  ScenePreset,
  VisualTheme,
} from '../types/domain'

/**
 * 互动游戏类型中文映射表
 */
export const GAME_TYPE_LABELS: Record<ActiveGameType, string> = {
  idle: '空闲待机',
  survivor_quiz: '一站到底',
  tug_of_war: '红蓝大拔河',
  barrage_lucky_bag: '弹幕福袋雨',
  cash_rush: '疯狂数钞票',
  majority_vote: '心有灵犀',
  mosaic_reveal: '马赛克大揭秘',
}

/**
 * 互动游戏阶段中文映射表
 */
export const GAME_PHASE_LABELS: Record<string, string> = {
  idle: '待机中',
  questioning: '答题中',
  revealed: '已揭晓',
  running: '进行中',
  active: '进行中',
  finished: '已结算',
  voting: '投票中',
  guessing: '猜图中',
  frozen: '已定格',
}

/**
 * 中奖记录核销状态中文映射表
 */
export const WINNER_STATUS_LABELS: Record<string, string> = {
  valid: '待核销',
  redeemed: '已核销',
  forfeited: '已弃权',
}

/**
 * 参与者入池审核状态中文映射表
 */
export const REVIEW_STATUS_LABELS: Record<ReviewStatus, string> = {
  pre_imported: '预导入白名单',
  pending: '待审核',
  approved: '已入池',
  rejected: '已驳回',
}

/**
 * 场次入池模式中文映射表
 */
export const JOIN_MODE_LABELS: Record<JoinMode, string> = {
  open: '免审直接入池',
  whitelist_or_apply: '白名单免审 + 现场申请待审',
  manual_review: '全员人工审核入池',
}

/**
 * 阵营标识中文映射表
 */
export const CAMP_LABELS: Record<CampType, string> = {
  red: '红方',
  blue: '蓝方',
}

/**
 * 活动场景预设中文映射表
 */
export const SCENE_PRESET_LABELS: Record<ScenePreset, string> = {
  annual_party: '公司年会预设',
  campus_event: '学校晚会/课堂预设',
  store_promo: '门店促销核销预设',
}

/**
 * 抽奖大屏视觉模式中文映射表
 */
export const VISUAL_THEME_LABELS: Record<VisualTheme, string> = {
  sphere_3d: '3D 星河',
  helix_3d: '3D 双螺旋',
  grid_3d: '3D 量子矩阵',
  slot_machine: '霓虹老虎机',
  marquee_grid: '炫光跑马灯',
  lucky_wheel: '幸运大转盘',
}

/**
 * 获取互动游戏类型的中文名称
 * @param game 游戏类型枚举
 * @returns 中文标签
 */
export function getGameTypeLabel(game: string): string {
  return GAME_TYPE_LABELS[game as ActiveGameType] ?? game
}

/**
 * 获取互动游戏阶段的中文名称
 * @param phase 阶段枚举
 * @returns 中文标签
 */
export function getGamePhaseLabel(phase: string): string {
  return GAME_PHASE_LABELS[phase] ?? phase
}

/**
 * 获取中奖记录状态的中文名称
 * @param status 状态枚举
 * @returns 中文标签
 */
export function getWinnerStatusLabel(status: string): string {
  return WINNER_STATUS_LABELS[status] ?? status
}

/**
 * 获取入池审核状态的中文名称
 * @param status 审核状态枚举
 * @returns 中文标签
 */
export function getReviewStatusLabel(status: string): string {
  return REVIEW_STATUS_LABELS[status as ReviewStatus] ?? status
}

/**
 * 获取入池模式的中文名称
 * @param mode 入池模式枚举
 * @returns 中文标签
 */
export function getJoinModeLabel(mode: string): string {
  return JOIN_MODE_LABELS[mode as JoinMode] ?? mode
}

/**
 * 获取阵营的中文名称
 * @param camp 阵营枚举
 * @returns 中文标签
 */
export function getCampLabel(camp: string): string {
  return CAMP_LABELS[camp as CampType] ?? camp
}

/**
 * 获取场景预设的中文名称
 * @param preset 场景预设枚举
 * @returns 中文标签
 */
export function getScenePresetLabel(preset: string): string {
  return SCENE_PRESET_LABELS[preset as ScenePreset] ?? preset
}

/**
 * 获取视觉模式的中文名称
 * @param theme 视觉模式枚举
 * @returns 中文标签
 */
export function getVisualThemeLabel(theme: string): string {
  return VISUAL_THEME_LABELS[theme as VisualTheme] ?? theme
}
