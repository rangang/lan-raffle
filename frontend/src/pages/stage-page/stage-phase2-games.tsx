import { useEffect, useRef, useState } from 'react'
import type { StageGameState } from '../../types/domain'

interface Phase2StageProps {
  game: StageGameState
}

const MAJORITY_OPTION_CODES = ['A', 'B', 'C', 'D', 'E', 'F']
const MOSAIC_OPTION_CODES = ['A', 'B', 'C', 'D']
const CANVAS_SIZE = 360
const MIN_MOSAIC_GRID = 8
const MAX_MOSAIC_GRID = 64

/**
 * 在 360x360 标准坐标系下绘制「热气咖啡杯」高辨识度离线几何彩绘
 * @param ctx 目标画布 2D 上下文
 */
function drawCoffeePuzzle(ctx: CanvasRenderingContext2D): void {
  // 深绯红暖调晚宴背景
  const bg = ctx.createRadialGradient(180, 175, 24, 180, 180, 220)
  bg.addColorStop(0, '#5a2130')
  bg.addColorStop(1, '#1b090f')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

  // 托盘底盘与高光
  ctx.fillStyle = '#d99b88'
  ctx.beginPath()
  ctx.ellipse(174, 276, 112, 24, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#f7d6c8'
  ctx.beginPath()
  ctx.ellipse(174, 271, 92, 16, 0, 0, Math.PI * 2)
  ctx.fill()

  // 咖啡杯把手
  ctx.strokeStyle = '#f3c6b6'
  ctx.lineWidth = 18
  ctx.beginPath()
  ctx.arc(248, 198, 34, -Math.PI * 0.45, Math.PI * 0.48)
  ctx.stroke()

  // 咖啡杯主体
  const cupGrad = ctx.createLinearGradient(94, 138, 254, 266)
  cupGrad.addColorStop(0, '#fff4ee')
  cupGrad.addColorStop(0.55, '#f3c6b6')
  cupGrad.addColorStop(1, '#c97b68')
  ctx.fillStyle = cupGrad
  ctx.beginPath()
  ctx.moveTo(96, 146)
  ctx.lineTo(252, 146)
  ctx.quadraticCurveTo(246, 266, 174, 268)
  ctx.quadraticCurveTo(102, 266, 96, 146)
  ctx.closePath()
  ctx.fill()

  // 咖啡杯口与浓郁浓缩咖啡液面
  ctx.fillStyle = '#faf3f0'
  ctx.beginPath()
  ctx.ellipse(174, 146, 78, 18, 0, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#4a1d14'
  ctx.beginPath()
  ctx.ellipse(174, 147, 66, 13, 0, 0, Math.PI * 2)
  ctx.fill()

  // 拉花奶泡点缀
  ctx.fillStyle = '#f5d0a9'
  ctx.beginPath()
  ctx.ellipse(174, 147, 26, 5, 0, 0, Math.PI * 2)
  ctx.fill()

  // 三缕上升热气曲线
  ctx.strokeStyle = '#f7d6c8'
  ctx.lineWidth = 8
  ctx.lineCap = 'round'
  const steamXList = [138, 174, 210]
  steamXList.forEach((sx, idx) => {
    const topY = idx === 1 ? 52 : 66
    ctx.beginPath()
    ctx.moveTo(sx, 120)
    ctx.bezierCurveTo(sx - 18, 102, sx + 18, 84, sx, topY)
    ctx.stroke()
  })
}

/**
 * 在 360x360 标准坐标系下绘制「升空火箭」高辨识度离线几何彩绘
 * @param ctx 目标画布 2D 上下文
 */
function drawRocketPuzzle(ctx: CanvasRenderingContext2D): void {
  // 深空星夜背景
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_SIZE)
  bg.addColorStop(0, '#0f172a')
  bg.addColorStop(0.65, '#1e1026')
  bg.addColorStop(1, '#31111e')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

  // 星光点阵
  const stars: Array<[number, number, number]> = [
    [52, 58, 4],
    [304, 68, 5],
    [76, 152, 3],
    [292, 176, 4],
    [60, 264, 4],
    [314, 274, 3],
    [118, 44, 3],
    [252, 40, 4],
  ]
  ctx.fillStyle = '#f7d6c8'
  stars.forEach(([x, y, r]) => {
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  })

  // 尾部火焰（外焰与内焰）
  ctx.fillStyle = '#f43f5e'
  ctx.beginPath()
  ctx.moveTo(146, 250)
  ctx.lineTo(180, 336)
  ctx.lineTo(214, 250)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#f5d0a9'
  ctx.beginPath()
  ctx.moveTo(158, 250)
  ctx.lineTo(180, 308)
  ctx.lineTo(202, 250)
  ctx.closePath()
  ctx.fill()

  // 左右尾翼
  ctx.fillStyle = '#e11d48'
  ctx.beginPath()
  ctx.moveTo(136, 198)
  ctx.lineTo(84, 258)
  ctx.lineTo(136, 246)
  ctx.closePath()
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(224, 198)
  ctx.lineTo(276, 258)
  ctx.lineTo(224, 246)
  ctx.closePath()
  ctx.fill()

  // 箭体主机身
  const bodyGrad = ctx.createLinearGradient(130, 62, 230, 254)
  bodyGrad.addColorStop(0, '#fff8f5')
  bodyGrad.addColorStop(0.6, '#f3c6b6')
  bodyGrad.addColorStop(1, '#d99b88')
  ctx.fillStyle = bodyGrad
  ctx.beginPath()
  ctx.moveTo(180, 42)
  ctx.quadraticCurveTo(234, 110, 224, 252)
  ctx.lineTo(136, 252)
  ctx.quadraticCurveTo(126, 110, 180, 42)
  ctx.closePath()
  ctx.fill()

  // 红色鼻锥装饰
  ctx.fillStyle = '#f43f5e'
  ctx.beginPath()
  ctx.moveTo(180, 42)
  ctx.quadraticCurveTo(206, 74, 212, 108)
  ctx.lineTo(148, 108)
  ctx.quadraticCurveTo(154, 74, 180, 42)
  ctx.closePath()
  ctx.fill()

  // 圆形舷窗
  ctx.fillStyle = '#38bdf8'
  ctx.beginPath()
  ctx.arc(180, 162, 26, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#1e1026'
  ctx.lineWidth = 8
  ctx.stroke()

  // 舷窗高光
  ctx.fillStyle = '#e0f2fe'
  ctx.beginPath()
  ctx.arc(171, 153, 8, 0, Math.PI * 2)
  ctx.fill()
}

/**
 * 在 360x360 标准坐标系下绘制「古典吉他」高辨识度离线几何彩绘
 * @param ctx 目标画布 2D 上下文
 */
function drawGuitarPuzzle(ctx: CanvasRenderingContext2D): void {
  // 温暖琥珀红丝绒背景
  const bg = ctx.createRadialGradient(180, 180, 30, 180, 180, 230)
  bg.addColorStop(0, '#4d1f2a')
  bg.addColorStop(1, '#16070b')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

  ctx.save()
  ctx.translate(180, 180)
  ctx.rotate(-Math.PI / 5)

  // 吉他琴颈与琴头
  ctx.fillStyle = '#4a2518'
  ctx.fillRect(-16, -158, 32, 156)
  ctx.fillStyle = '#2d140c'
  ctx.fillRect(-24, -172, 48, 36)

  // 调音弦钮
  ctx.fillStyle = '#f5d0a9'
  const pegYList = [-164, -152, -142]
  pegYList.forEach((py) => {
    ctx.beginPath()
    ctx.arc(-30, py, 5, 0, Math.PI * 2)
    ctx.arc(30, py, 5, 0, Math.PI * 2)
    ctx.fill()
  })

  // 吉他音箱双圆弧主体
  const woodGrad = ctx.createLinearGradient(-84, -20, 84, 146)
  woodGrad.addColorStop(0, '#f5d0a9')
  woodGrad.addColorStop(0.5, '#d98a5f')
  woodGrad.addColorStop(1, '#8c3f27')
  ctx.fillStyle = woodGrad

  ctx.beginPath()
  ctx.arc(0, 14, 56, 0, Math.PI * 2)
  ctx.fill()

  ctx.beginPath()
  ctx.arc(0, 86, 76, 0, Math.PI * 2)
  ctx.fill()

  // 音孔与花边
  ctx.fillStyle = '#210b0e'
  ctx.beginPath()
  ctx.arc(0, 34, 24, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = '#f7d6c8'
  ctx.lineWidth = 4
  ctx.stroke()

  // 琴码
  ctx.fillStyle = '#2d140c'
  ctx.fillRect(-34, 96, 68, 16)

  // 琴弦
  ctx.strokeStyle = 'rgba(255, 248, 245, 0.82)'
  ctx.lineWidth = 2
  const stringOffsets = [-9, -3, 3, 9]
  stringOffsets.forEach((sx) => {
    ctx.beginPath()
    ctx.moveTo(sx, -148)
    ctx.lineTo(sx, 102)
    ctx.stroke()
  })

  ctx.restore()
}

/**
 * 在 360x360 标准坐标系下绘制「璀璨玫瑰金钻石」高辨识度离线几何彩绘
 * @param ctx 目标画布 2D 上下文
 */
function drawDiamondPuzzle(ctx: CanvasRenderingContext2D): void {
  // 深绛红丝绒珠宝盒背景
  const bg = ctx.createRadialGradient(180, 164, 18, 180, 180, 224)
  bg.addColorStop(0, '#5d2134')
  bg.addColorStop(0.6, '#290d16')
  bg.addColorStop(1, '#120509')
  ctx.fillStyle = bg
  ctx.fillRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

  // 钻石外轮廓顶点
  const topLeftX = 112
  const topRightX = 248
  const topY = 92
  const midLeftX = 58
  const midRightX = 302
  const midY = 152
  const bottomX = 180
  const bottomY = 296

  // 上半冠部刻面
  ctx.fillStyle = '#fff5f0'
  ctx.beginPath()
  ctx.moveTo(topLeftX, topY)
  ctx.lineTo(topRightX, topY)
  ctx.lineTo(222, midY)
  ctx.lineTo(138, midY)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#f7d6c8'
  ctx.beginPath()
  ctx.moveTo(topLeftX, topY)
  ctx.lineTo(138, midY)
  ctx.lineTo(midLeftX, midY)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#e7b19e'
  ctx.beginPath()
  ctx.moveTo(topRightX, topY)
  ctx.lineTo(midRightX, midY)
  ctx.lineTo(222, midY)
  ctx.closePath()
  ctx.fill()

  // 下半亭部三切面
  ctx.fillStyle = '#d99b88'
  ctx.beginPath()
  ctx.moveTo(midLeftX, midY)
  ctx.lineTo(138, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#f3c6b6'
  ctx.beginPath()
  ctx.moveTo(138, midY)
  ctx.lineTo(222, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.closePath()
  ctx.fill()

  ctx.fillStyle = '#b96f5d'
  ctx.beginPath()
  ctx.moveTo(222, midY)
  ctx.lineTo(midRightX, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.closePath()
  ctx.fill()

  // 刻面锐利高光边线
  ctx.strokeStyle = 'rgba(255, 250, 246, 0.72)'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(topLeftX, topY)
  ctx.lineTo(topRightX, topY)
  ctx.lineTo(midRightX, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.lineTo(midLeftX, midY)
  ctx.closePath()
  ctx.moveTo(midLeftX, midY)
  ctx.lineTo(midRightX, midY)
  ctx.moveTo(138, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.moveTo(222, midY)
  ctx.lineTo(bottomX, bottomY)
  ctx.stroke()

  // 四角星芒闪耀
  ctx.fillStyle = '#fff8f5'
  const sparkles: Array<[number, number, number]> = [
    [92, 66, 16],
    [278, 86, 12],
    [264, 248, 10],
  ]
  sparkles.forEach(([cx, cy, size]) => {
    ctx.beginPath()
    ctx.moveTo(cx, cy - size)
    ctx.quadraticCurveTo(cx, cy, cx + size, cy)
    ctx.quadraticCurveTo(cx, cy, cx, cy + size)
    ctx.quadraticCurveTo(cx, cy, cx - size, cy)
    ctx.quadraticCurveTo(cx, cy, cx, cy - size)
    ctx.fill()
  })
}

/**
 * 根据服务端下发的谜题键名分派对应的离线矢量绘制函数
 * @param ctx 2D 画布上下文
 * @param puzzleKey 谜题键名（coffee / rocket / guitar / diamond）
 */
function drawMosaicPuzzleArtwork(ctx: CanvasRenderingContext2D, puzzleKey: string): void {
  switch (puzzleKey) {
    case 'coffee':
      drawCoffeePuzzle(ctx)
      break
    case 'rocket':
      drawRocketPuzzle(ctx)
      break
    case 'guitar':
      drawGuitarPuzzle(ctx)
      break
    case 'diamond':
    default:
      drawDiamondPuzzle(ctx)
      break
  }
}

/**
 * 大屏舞台：疯狂数钞票 · 迎财神冲刺
 * 展示初赛/决赛阶段、全场累计总张数、晋级席位提示以及个人手速 Top 10 双列榜
 * @param props 大屏游戏舞台状态
 * @returns 疯狂数钞票舞台组件
 */
export function CashRushStage({ game }: Phase2StageProps) {
  const finalistCount = game.cash_finalist_ids.length
  const leftColumn = game.cash_top10.slice(0, 5)
  const rightColumn = game.cash_top10.slice(5, 10)

  return (
    <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 32px' }}>
      {/* 顶部标题与全场累计总张数 */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          paddingBottom: 20,
          marginBottom: 24,
          borderBottom: '1px solid var(--outline-variant)',
          gap: 24,
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
            <span
              className="mono"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '4px 12px',
                borderRadius: 999,
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 2,
                background: game.cash_is_finals
                  ? 'var(--champagne-gradient)'
                  : 'rgba(243, 198, 182, 0.14)',
                color: game.cash_is_finals ? 'var(--on-primary)' : 'var(--primary)',
                border: '1px solid rgba(243, 198, 182, 0.48)',
              }}
            >
              {game.cash_is_finals ? 'FINALS ROUND' : 'PRELIMINARY ROUND'}
            </span>
            {finalistCount > 0 && (
              <span
                className="pill-badge"
                style={{
                  borderColor: 'rgba(245, 208, 169, 0.45)',
                  color: 'var(--secondary)',
                }}
              >
                已有 <strong className="mono">{finalistCount}</strong> 人锁定决赛席位
              </span>
            )}
          </div>
          <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
            疯狂数钞票 · 迎财神冲刺
          </h2>
        </div>

        <div style={{ textAlign: 'right' }}>
          <div style={{ fontSize: 12, letterSpacing: 2, color: 'var(--on-surface-variant)', marginBottom: 2 }}>
            全场累计总张数
          </div>
          <div
            className="mono champagne-text tnum"
            style={{ fontSize: 60, fontWeight: 800, lineHeight: 1.02 }}
          >
            {game.cash_total.toLocaleString()}
            <span style={{ fontSize: 20, marginLeft: 8 }}>张</span>
          </div>
        </div>
      </div>

      {/* 个人手速 Top 10 双列丝绒排行榜 */}
      {game.cash_top10.length === 0 ? (
        <div
          className="velvet-rim-card"
          style={{
            padding: '48px 32px',
            borderRadius: 20,
            textAlign: 'center',
            fontSize: 20,
            color: 'var(--on-surface-variant)',
          }}
        >
          请全场手机准备，向上疾速滑钞票，手速 Top 10 榜单即将点亮...
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
          {[leftColumn, rightColumn].map((column, colIdx) => (
            <div key={colIdx === 0 ? 'top-1-5' : 'top-6-10'} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {column.map((entry, rowIdx) => {
                const rank = colIdx * 5 + rowIdx + 1
                const isTopThree = rank <= 3
                return (
                  <div
                    key={entry.participant_id}
                    className={isTopThree ? 'velvet-rim-card' : 'velvet-surface'}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: isTopThree ? '16px 22px' : '14px 20px',
                      borderRadius: 16,
                      borderColor: isTopThree ? 'rgba(245, 208, 169, 0.72)' : 'var(--outline-variant)',
                      boxShadow: isTopThree
                        ? '0 10px 28px rgba(0, 0, 0, 0.42), 0 0 20px rgba(243, 198, 182, 0.18)'
                        : undefined,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
                      <span
                        className="mono"
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 10,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: 15,
                          fontWeight: 800,
                          flexShrink: 0,
                          background: isTopThree
                            ? 'var(--champagne-gradient)'
                            : 'rgba(243, 198, 182, 0.10)',
                          color: isTopThree ? 'var(--on-primary)' : 'var(--primary)',
                        }}
                      >
                        {String(rank).padStart(2, '0')}
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: isTopThree ? 20 : 18,
                            fontWeight: 700,
                            color: 'var(--on-surface)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {entry.display_name}
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--on-surface-variant)' }}>
                          {entry.group_name}
                        </div>
                      </div>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <span
                        className={isTopThree ? 'mono champagne-text' : 'mono'}
                        style={{
                          fontSize: isTopThree ? 26 : 22,
                          fontWeight: 800,
                          color: isTopThree ? undefined : 'var(--secondary)',
                        }}
                      >
                        {entry.score.toLocaleString()}
                      </span>
                      <span style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginLeft: 4 }}>张</span>
                    </div>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/**
 * 大屏舞台：心有灵犀 · 多数派默契挑战 & 节目打分器
 * 展示题目、投票状态、2~6 选项实时光学票数分布、揭晓后的全场显眼包特写与默契 Top 5
 * @param props 大屏游戏舞台状态
 * @returns 多数派默契挑战舞台组件
 */
export function MajorityVoteStage({ game }: Phase2StageProps) {
  const isRevealed =
    game.majority_winning_option !== null && game.majority_winning_option !== undefined
  const totalVotes = Object.values(game.majority_counts).reduce((acc, n) => acc + n, 0)
  const outlierOptionIndex = game.majority_outlier_option
  const outlierOptionText =
    outlierOptionIndex !== null && outlierOptionIndex !== undefined
      ? `${MAJORITY_OPTION_CODES[outlierOptionIndex] ?? String(outlierOptionIndex + 1)}. ${
          game.majority_options[outlierOptionIndex] ?? ''
        }`
      : ''

  return (
    <div style={{ maxWidth: 1140, margin: '24px auto', padding: '0 32px' }}>
      {/* 顶部标题与当前阶段状态 */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          paddingBottom: 18,
          marginBottom: 22,
          borderBottom: '1px solid var(--outline-variant)',
        }}
      >
        <div>
          <div className="mono" style={{ fontSize: 12, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
            MAJORITY CONSENSUS · AUDIENCE PULSE
          </div>
          <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
            心有灵犀 · 多数派默契挑战
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <span className="pill-badge" style={{ fontSize: 13, padding: '6px 14px' }}>
            <span
              className="live-dot"
              style={{
                background: isRevealed ? 'var(--secondary)' : 'var(--success)',
                boxShadow: isRevealed ? '0 0 8px var(--secondary)' : '0 0 8px var(--success)',
              }}
            />
            {isRevealed ? '已揭晓' : '投票中'}
          </span>
          <span className="mono" style={{ fontSize: 16, color: 'var(--on-surface-variant)' }}>
            累计 <strong style={{ color: 'var(--primary)' }}>{totalVotes}</strong> 票
          </span>
        </div>
      </div>

      {/* 题目横幅 */}
      <div
        className="velvet-rim-card"
        style={{
          padding: '22px 28px',
          borderRadius: 18,
          fontSize: 26,
          fontWeight: 700,
          lineHeight: 1.4,
          marginBottom: 22,
        }}
      >
        {game.majority_prompt || '请全场手机准备，等待主持人推送默契挑战题目...'}
      </div>

      {/* 主内容双栏：左侧实时光学柱状票数分布，右侧显眼包特写与默契 Top 5 */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.45fr 1fr', gap: 22, alignItems: 'start' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {game.majority_options.map((opt, idx) => {
            const code = MAJORITY_OPTION_CODES[idx] ?? String(idx + 1)
            const votes = game.majority_counts[idx] ?? 0
            const pct = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0
            const isWinner = isRevealed && game.majority_winning_option === idx

            return (
              <div
                key={`${code}-${opt}`}
                className="velvet-surface"
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  padding: '18px 22px',
                  borderRadius: 16,
                  borderColor: isWinner ? 'rgba(74, 222, 128, 0.78)' : 'var(--outline-variant)',
                  boxShadow: isWinner ? '0 0 24px rgba(74, 222, 128, 0.16)' : undefined,
                }}
              >
                {/* 光学柱状票数填充条 */}
                <div
                  style={{
                    position: 'absolute',
                    inset: '0 auto 0 0',
                    width: `${pct}%`,
                    background: isWinner
                      ? 'linear-gradient(90deg, rgba(74, 222, 128, 0.28), rgba(74, 222, 128, 0.12))'
                      : 'linear-gradient(90deg, rgba(243, 198, 182, 0.22), rgba(243, 198, 182, 0.08))',
                    transition: 'width 0.28s var(--ease-out-expo)',
                    pointerEvents: 'none',
                  }}
                />
                <div
                  style={{
                    position: 'relative',
                    zIndex: 1,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 16,
                  }}
                >
                  <div style={{ fontSize: 20, fontWeight: 600 }}>
                    <strong style={{ color: isWinner ? 'var(--success)' : 'var(--primary)', marginRight: 10 }}>
                      {code}.
                    </strong>
                    <span>{opt}</span>
                    {isWinner && (
                      <span
                        className="mono"
                        style={{
                          marginLeft: 10,
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 999,
                          background: 'rgba(74, 222, 128, 0.18)',
                          color: 'var(--success)',
                          border: '1px solid rgba(74, 222, 128, 0.45)',
                        }}
                      >
                        MAJORITY
                      </span>
                    )}
                  </div>
                  <div className="mono tnum" style={{ fontSize: 17, flexShrink: 0 }}>
                    <strong style={{ color: isWinner ? 'var(--success)' : 'var(--secondary)' }}>
                      {votes} 票
                    </strong>
                    <span style={{ color: 'var(--on-surface-variant)', marginLeft: 8, fontSize: 14 }}>
                      ({pct}%)
                    </span>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* 右侧：全场显眼包特写 + 默契累计积分 Top 5 */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {isRevealed && game.majority_outlier_name && (
            <div
              className="velvet-rim-card breathing-badge"
              style={{
                padding: '22px 24px',
                borderRadius: 18,
                borderColor: 'rgba(245, 208, 169, 0.72)',
              }}
            >
              <div className="mono" style={{ fontSize: 11, letterSpacing: 2.5, color: 'var(--primary)' }}>
                OUTLIER SPOTLIGHT
              </div>
              <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--secondary)', marginTop: 4 }}>
                全场显眼包
              </div>
              <div className="champagne-text" style={{ fontSize: 30, fontWeight: 800, margin: '6px 0 8px' }}>
                {game.majority_outlier_name}
              </div>
              {outlierOptionText && (
                <div style={{ fontSize: 15, color: 'var(--on-surface-soft)' }}>
                  独辟蹊径选择了：<strong style={{ color: 'var(--primary)' }}>{outlierOptionText}</strong>
                </div>
              )}
            </div>
          )}

          <div className="velvet-surface" style={{ padding: '18px 22px', borderRadius: 18 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 12,
              }}
            >
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>
                默契累计积分 TOP 5
              </h3>
              <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                CONSENSUS SCORE
              </span>
            </div>

            {game.majority_top5.length === 0 ? (
              <div style={{ padding: '16px 0', color: 'var(--on-surface-variant)', fontSize: 14 }}>
                揭晓首轮多数派结果后生成默契榜
              </div>
            ) : (
              game.majority_top5.map((entry, idx) => (
                <div
                  key={entry.participant_id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '10px 0',
                    borderBottom:
                      idx === game.majority_top5.length - 1 ? 'none' : '1px solid var(--outline-variant)',
                    fontSize: 16,
                  }}
                >
                  <span>
                    <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                      0{idx + 1}
                    </span>
                    {entry.display_name}{' '}
                    <small style={{ color: 'var(--on-surface-variant)' }}>({entry.group_name})</small>
                  </span>
                  <strong className="mono" style={{ color: 'var(--secondary)' }}>
                    {entry.score}
                  </strong>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * 以居中 cover 裁剪方式将自定义图片绘制到正方形画布，确保任意比例照片不变形
 * @param ctx 目标画布 2D 上下文
 * @param img 已加载完成的图片元素
 * @param targetSize 目标正方形画布边长
 */
function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetSize: number,
): void {
  const srcW = img.naturalWidth || img.width
  const srcH = img.naturalHeight || img.height
  if (srcW <= 0 || srcH <= 0) return

  const side = Math.min(srcW, srcH)
  const sx = (srcW - side) / 2
  const sy = (srcH - side) / 2
  ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize)
}

/**
 * 大屏舞台：马赛克大揭秘 · 猜图王
 * 左侧为 100% 离线 Canvas 逐级清晰谜题画板（360x360，优先渲染自定义图片，失败时无缝回退内置 4 套矢量彩绘），右侧为题目、清晰度进度、A~D 选项与极速猜中 Top 5
 * @param props 大屏游戏舞台状态
 * @returns 马赛克大揭秘舞台组件
 */
export function MosaicRevealStage({ game }: Phase2StageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [loadedImage, setLoadedImage] = useState<{ url: string; img: HTMLImageElement } | null>(null)
  const [imageLoadErrorUrl, setImageLoadErrorUrl] = useState<string>('')
  const isRevealed =
    game.mosaic_revealed_answer !== null && game.mosaic_revealed_answer !== undefined
  const effectiveProgress = isRevealed ? 1 : Math.min(1, Math.max(0, game.mosaic_progress))
  const clarityPercent = Math.round(effectiveProgress * 100)
  const customImageUrl = game.mosaic_image_url?.trim() || ''
  const customImage = loadedImage && loadedImage.url === customImageUrl ? loadedImage.img : null
  const isCustomImageLoading =
    Boolean(customImageUrl) && !customImage && imageLoadErrorUrl !== customImageUrl

  useEffect(() => {
    // NOTE: 切换新图 URL 时立即清空旧图状态，等待新 Image 加载完成，防止短暂闪现上一张底图
    setLoadedImage(null)
    setImageLoadErrorUrl('')
    if (!customImageUrl) {
      return undefined
    }
    let active = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      if (active) {
        setLoadedImage({ url: customImageUrl, img })
      }
    }
    img.onerror = () => {
      // NOTE: 自定义谜题图加载失败时自动回退内置矢量彩绘，保证舞台永不黑屏
      if (active) {
        setLoadedImage(null)
        setImageLoadErrorUrl(customImageUrl)
      }
    }
    img.src = customImageUrl
    return () => {
      active = false
    }
  }, [customImageUrl])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) {
      return
    }
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      return
    }

    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

    // NOTE: 新自定义图片加载期间保持画布清空，避免短暂闪现旧图或内置矢量占位图
    if (isCustomImageLoading) {
      return
    }

    // 清晰度达到 98% 或已揭晓时直接绘制 360x360 原生高清画面
    if (effectiveProgress >= 0.98) {
      ctx.imageSmoothingEnabled = true
      if (customImage) {
        drawCoverImage(ctx, customImage, CANVAS_SIZE)
      } else {
        drawMosaicPuzzleArtwork(ctx, game.mosaic_puzzle_key)
      }
      return
    }

    // 先将谜题按缩放比例绘制到低分辨率离屏 Canvas，再关闭插值放大实现真实像素块马赛克
    const gridSize = Math.max(
      MIN_MOSAIC_GRID,
      Math.round(MIN_MOSAIC_GRID + (MAX_MOSAIC_GRID - MIN_MOSAIC_GRID) * effectiveProgress),
    )
    const offscreen = document.createElement('canvas')
    offscreen.width = gridSize
    offscreen.height = gridSize
    const offCtx = offscreen.getContext('2d')
    if (!offCtx) {
      return
    }

    if (customImage) {
      drawCoverImage(offCtx, customImage, gridSize)
    } else {
      const scale = gridSize / CANVAS_SIZE
      offCtx.save()
      offCtx.scale(scale, scale)
      drawMosaicPuzzleArtwork(offCtx, game.mosaic_puzzle_key)
      offCtx.restore()
    }

    ctx.imageSmoothingEnabled = false
    ctx.drawImage(offscreen, 0, 0, gridSize, gridSize, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
  }, [game.mosaic_puzzle_key, customImage, isCustomImageLoading, effectiveProgress])

  return (
    <div style={{ maxWidth: 1140, margin: '24px auto', padding: '0 32px' }}>
      {/* 顶部标题 */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-end',
          paddingBottom: 18,
          marginBottom: 22,
          borderBottom: '1px solid var(--outline-variant)',
        }}
      >
        <div>
          <div className="mono" style={{ fontSize: 12, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
            OFFLINE MOSAIC REVEAL · SPEED GUESS
          </div>
          <h2 className="champagne-text" style={{ fontSize: 34, fontWeight: 800 }}>
            马赛克大揭秘 · 猜图王
          </h2>
        </div>

        <span className="pill-badge" style={{ fontSize: 13, padding: '6px 14px' }}>
          <span
            className="live-dot"
            style={{
              background: isRevealed ? 'var(--secondary)' : 'var(--success)',
              boxShadow: isRevealed ? '0 0 8px var(--secondary)' : '0 0 8px var(--success)',
            }}
          />
          {isRevealed ? '谜底已揭晓' : `当前清晰度 ${clarityPercent}%`}
        </span>
      </div>

      {/* 左右双栏：左 360x360 离线马赛克画板，右题目/清晰度条/选项/Top 5 */}
      <div style={{ display: 'grid', gridTemplateColumns: '400px 1fr', gap: 28, alignItems: 'start' }}>
        <div
          className="velvet-rim-card"
          style={{
            padding: 20,
            borderRadius: 22,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <canvas
            ref={canvasRef}
            width={CANVAS_SIZE}
            height={CANVAS_SIZE}
            style={{
              width: CANVAS_SIZE,
              height: CANVAS_SIZE,
              borderRadius: 16,
              border: '1px solid rgba(243, 198, 182, 0.36)',
              display: 'block',
              imageRendering: 'pixelated',
            }}
          />
          <div
            className="mono"
            style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--on-surface-variant)',
            }}
          >
            <span>RESOLUTION CLARITY</span>
            <strong style={{ color: 'var(--primary)' }}>{clarityPercent}%</strong>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* 题目与清晰度进度条 */}
          <div className="velvet-rim-card" style={{ padding: '20px 24px', borderRadius: 18 }}>
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.4, marginBottom: 14 }}>
              {game.mosaic_prompt || '观察左侧逐渐清晰的画面，抢先锁定正确答案！'}
            </div>
            <div
              style={{
                height: 10,
                borderRadius: 999,
                background: 'var(--surface-low)',
                border: '1px solid var(--outline-variant)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${clarityPercent}%`,
                  height: '100%',
                  background: isRevealed
                    ? 'linear-gradient(90deg, #4ade80, #86efac)'
                    : 'var(--champagne-gradient)',
                  transition: 'width 0.25s ease',
                }}
              />
            </div>
          </div>

          {/* A~D 选项卡片 */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {game.mosaic_options.map((opt, idx) => {
              const code = MOSAIC_OPTION_CODES[idx] ?? String(idx + 1)
              const isCorrect = isRevealed && game.mosaic_revealed_answer === idx
              return (
                <div
                  key={`${code}-${opt}`}
                  className="velvet-surface"
                  style={{
                    padding: '16px 20px',
                    borderRadius: 14,
                    fontSize: 20,
                    fontWeight: 600,
                    borderColor: isCorrect ? 'rgba(74, 222, 128, 0.78)' : 'var(--outline-variant)',
                    background: isCorrect ? 'rgba(74, 222, 128, 0.14)' : undefined,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>
                    <strong style={{ color: isCorrect ? 'var(--success)' : 'var(--primary)', marginRight: 10 }}>
                      {code}.
                    </strong>
                    {opt}
                  </span>
                  {isCorrect && (
                    <span className="mono" style={{ fontSize: 12, color: 'var(--success)' }}>
                      CORRECT
                    </span>
                  )}
                </div>
              )
            })}
          </div>

          {/* 极速猜中积分榜 Top 5 */}
          <div className="velvet-surface" style={{ padding: '16px 20px', borderRadius: 16 }}>
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 10,
              }}
            >
              <h3 style={{ fontSize: 15, fontWeight: 700, color: 'var(--primary)' }}>
                极速猜中积分榜 TOP 5
              </h3>
              <span className="mono" style={{ fontSize: 11, color: 'var(--on-surface-variant)' }}>
                FASTEST DETECTIVES
              </span>
            </div>

            {game.mosaic_top5.length === 0 ? (
              <div style={{ padding: '10px 0', color: 'var(--on-surface-variant)', fontSize: 14 }}>
                首位抢先猜中谜底的嘉宾将登上榜首
              </div>
            ) : (
              game.mosaic_top5.map((entry, idx) => (
                <div
                  key={entry.participant_id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '8px 0',
                    borderBottom:
                      idx === game.mosaic_top5.length - 1 ? 'none' : '1px solid var(--outline-variant)',
                    fontSize: 16,
                  }}
                >
                  <span>
                    <span className="mono" style={{ color: 'var(--primary)', marginRight: 10 }}>
                      0{idx + 1}
                    </span>
                    {entry.display_name}{' '}
                    <small style={{ color: 'var(--on-surface-variant)' }}>({entry.group_name})</small>
                  </span>
                  <strong className="mono" style={{ color: 'var(--secondary)' }}>
                    {entry.score}
                  </strong>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
