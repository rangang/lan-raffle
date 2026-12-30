import { type ChangeEvent, type FormEvent, useRef, useState } from 'react'
import { SparkIcon } from '../../components/icons'
import { ParticipantAvatar } from '../../components/participant-avatar'
import { compressAvatarImageFile } from '../../utils/avatar'

interface JoinApplyFormProps {
  sessionTitle: string
  allowJoin: boolean
  requirePin: boolean
  logoUrl?: string | null
  welcomeText?: string
  onSubmit: (data: {
    display_name: string
    group_name: string
    identifier_code: string
    entry_pin?: string
    avatar_url?: string | null
  }) => Promise<void>
}

/**
 * 手机端纯离线扫码主动入池申请表单（绛红丝绒电子请柬视觉，支持头像上传与默认头像实时预览）
 * @param props 场次入池控制参数、自定义品牌配置与提交回调
 * @returns 入池表单视图
 */
export function JoinApplyForm({
  sessionTitle,
  allowJoin,
  requirePin,
  logoUrl,
  welcomeText,
  onSubmit,
}: JoinApplyFormProps) {
  const [displayName, setDisplayName] = useState<string>('')
  const [groupName, setGroupName] = useState<string>('')
  const [identifierCode, setIdentifierCode] = useState<string>('')
  const [entryPin, setEntryPin] = useState<string>('')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false)
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [localError, setLocalError] = useState<string>('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleAvatarChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setLocalError('请选择图片文件作为头像')
      return
    }

    setUploadingAvatar(true)
    setLocalError('')
    try {
      const compressed = await compressAvatarImageFile(file)
      const formData = new FormData()
      formData.append('file', compressed)

      const response = await fetch('/api/v1/participant/avatar', {
        method: 'POST',
        credentials: 'include',
        body: formData,
      })
      if (!response.ok) {
        const errBody = (await response.json().catch(() => ({ detail: response.statusText }))) as {
          detail?: string
        }
        throw new Error(errBody.detail || '头像上传失败，请重试')
      }
      const result = (await response.json()) as { url: string }
      setAvatarUrl(result.url)
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '头像上传失败，请重试')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting || uploadingAvatar) return
    if (!displayName.trim()) {
      setLocalError('请填写您的姓名或昵称')
      return
    }
    if (requirePin && !entryPin.trim()) {
      setLocalError('请输入大屏公布的 4 位数字口令')
      return
    }
    setSubmitting(true)
    setLocalError('')
    try {
      await onSubmit({
        display_name: displayName.trim(),
        group_name: groupName.trim() || '现场观众',
        identifier_code: identifierCode.trim(),
        entry_pin: requirePin ? entryPin.trim() : undefined,
        avatar_url: avatarUrl,
      })
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '提交失败，请重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="stage-spotlight mobile-shell"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px 16px calc(24px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div
        className="velvet-rim-card"
        style={{
          width: '100%',
          maxWidth: 400,
          borderRadius: 22,
          padding: '28px 22px',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 18 }}>
          {logoUrl ? (
            <img
              src={logoUrl}
              alt="品牌徽标"
              style={{
                width: 52,
                height: 52,
                margin: '0 auto 12px',
                borderRadius: 14,
                objectFit: 'cover',
                display: 'block',
                border: '1px solid rgba(243, 198, 182, 0.45)',
              }}
            />
          ) : (
            <div
              style={{
                width: 44,
                height: 44,
                margin: '0 auto 12px',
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
          <h1 className="champagne-text" style={{ fontSize: 22, fontWeight: 800 }}>
            {sessionTitle}
          </h1>
          {welcomeText?.trim() && (
            <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 6 }}>
              {welcomeText.trim()}
            </p>
          )}
        </div>

        {!allowJoin ? (
          <div
            className="velvet-surface"
            style={{
              padding: 18,
              borderRadius: 12,
              textAlign: 'center',
              color: 'var(--on-surface-variant)',
            }}
          >
            暂未开放入池
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {/* 头像上传与默认头像实时预览区 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 8,
                marginBottom: 4,
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/*"
                onChange={(e) => void handleAvatarChange(e)}
                style={{ display: 'none' }}
              />
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  position: 'relative',
                  padding: 0,
                  border: 'none',
                  background: 'transparent',
                  cursor: uploadingAvatar ? 'wait' : 'pointer',
                  borderRadius: '50%',
                }}
                aria-label="上传个人头像"
              >
                <ParticipantAvatar
                  displayName={displayName.trim() || '我'}
                  avatarUrl={avatarUrl}
                  seed={displayName.trim() || 'guest-preview'}
                  size={76}
                  ringColor="var(--primary)"
                  ringWidth={2.5}
                  glow
                />
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    right: -2,
                    bottom: -2,
                    width: 26,
                    height: 26,
                    borderRadius: '50%',
                    background: 'var(--primary)',
                    color: 'var(--on-primary)',
                    border: '2px solid var(--surface)',
                    display: 'grid',
                    placeItems: 'center',
                    boxShadow: '0 2px 8px rgba(0, 0, 0, 0.35)',
                  }}
                >
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" />
                    <circle cx="12" cy="13" r="3" />
                  </svg>
                </span>
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
                <span style={{ color: 'var(--on-surface-variant)' }}>
                  {uploadingAvatar
                    ? '上传中...'
                    : avatarUrl
                      ? '点击更换头像'
                      : '点击上传头像'}
                </span>
                {avatarUrl && !uploadingAvatar && (
                  <button
                    type="button"
                    onClick={() => setAvatarUrl(null)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      color: 'var(--primary)',
                      fontSize: 12,
                      cursor: 'pointer',
                      padding: 0,
                      textDecoration: 'underline',
                    }}
                  >
                    用默认
                  </button>
                )}
              </div>
            </div>

            <input
              placeholder="姓名 / 昵称（必填）"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{ height: 44 }}
            />
            <input
              placeholder="部门 / 班级 / 战队（选填）"
              maxLength={24}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              style={{ height: 44 }}
            />
            <input
              placeholder="工号 / 手机号后4位（选填）"
              maxLength={24}
              value={identifierCode}
              onChange={(e) => setIdentifierCode(e.target.value)}
              style={{ height: 44 }}
            />
            {requirePin && (
              <input
                className="mono"
                placeholder="4 位数字口令"
                maxLength={4}
                inputMode="numeric"
                value={entryPin}
                onChange={(e) => setEntryPin(e.target.value)}
                style={{ height: 44 }}
              />
            )}
            {localError && (
              <div style={{ color: 'var(--danger)', fontSize: 13 }}>{localError}</div>
            )}
            <button
              type="submit"
              disabled={submitting || uploadingAvatar}
              className="btn btn-primary"
              style={{ height: 46, fontSize: 15, borderRadius: 12, marginTop: 6 }}
            >
              {uploadingAvatar
                ? '上传中...'
                : submitting
                  ? '提交中...'
                  : '加入奖池'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
