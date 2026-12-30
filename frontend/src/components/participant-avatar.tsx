import { type CSSProperties, useEffect, useState } from 'react'
import { extractAvatarInitials, resolveDefaultAvatarPalette } from '../utils/avatar'

interface ParticipantAvatarProps {
  displayName: string
  avatarUrl?: string | null
  seed?: string
  size?: number
  ringColor?: string
  ringWidth?: number
  glow?: boolean
  style?: CSSProperties
}

/**
 * 全站统一的参与者圆形头像组件：
 * - 优先展示用户上传的真实头像
 * - 无头像或图片加载失败时自动无缝降级为高质感确定性渐变首字默认头像
 * @param props 参与者姓名、头像 URL、尺寸与光环配置
 * @returns 圆形头像视图
 */
export function ParticipantAvatar({
  displayName,
  avatarUrl,
  seed,
  size = 44,
  ringColor = 'rgba(243, 198, 182, 0.55)',
  ringWidth = 2,
  glow = false,
  style,
}: ParticipantAvatarProps) {
  const [imgFailed, setImgFailed] = useState<boolean>(false)

  useEffect(() => {
    setImgFailed(false)
  }, [avatarUrl])

  const showImage = Boolean(avatarUrl && !imgFailed)
  const palette = resolveDefaultAvatarPalette(seed || displayName)
  const initials = extractAvatarInitials(displayName)
  const fontSize = Math.max(11, Math.round(size * (initials.length > 1 ? 0.34 : 0.44)))

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        overflow: 'hidden',
        flexShrink: 0,
        position: 'relative',
        display: 'grid',
        placeItems: 'center',
        border: `${ringWidth}px solid ${ringColor}`,
        background: showImage
          ? 'var(--surface-container)'
          : `linear-gradient(135deg, ${palette.from}, ${palette.to})`,
        boxShadow: glow
          ? `0 0 ${Math.round(size * 0.38)}px color-mix(in srgb, ${ringColor} 55%, transparent)`
          : '0 4px 12px rgba(0, 0, 0, 0.28)',
        userSelect: 'none',
        ...style,
      }}
    >
      {showImage ? (
        <img
          src={avatarUrl!}
          alt={displayName}
          onError={() => setImgFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        <>
          <span
            aria-hidden="true"
            style={{
              position: 'absolute',
              inset: 0,
              background:
                'radial-gradient(circle at 30% 28%, rgba(255, 255, 255, 0.34), transparent 62%)',
              pointerEvents: 'none',
            }}
          />
          <span
            style={{
              position: 'relative',
              zIndex: 1,
              color: palette.text,
              fontSize,
              fontWeight: 700,
              letterSpacing: initials.length > 1 ? 0.5 : 0,
              lineHeight: 1,
            }}
          >
            {initials}
          </span>
        </>
      )}
    </div>
  )
}
