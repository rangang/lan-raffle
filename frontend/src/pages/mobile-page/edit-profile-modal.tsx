import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from 'react'
import { ParticipantAvatar } from '../../components/participant-avatar'
import type { ParticipantPublic } from '../../types/domain'
import { compressAvatarImageFile } from '../../utils/avatar'

interface EditProfileModalProps {
  open: boolean
  participant: ParticipantPublic
  onClose: () => void
  onSave: (data: {
    display_name: string
    group_name: string
    avatar_url: string | null
  }) => Promise<void>
}

/**
 * 移动端已入池观众自助修改资料弹窗（支持修改姓名、分组及更换/恢复默认头像）
 * @param props 弹窗开关、当前参与者数据与保存回调
 * @returns 修改资料浮层
 */
export function EditProfileModal({
  open,
  participant,
  onClose,
  onSave,
}: EditProfileModalProps) {
  const [displayName, setDisplayName] = useState<string>(participant.display_name)
  const [groupName, setGroupName] = useState<string>(participant.group_name)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(participant.avatar_url ?? null)
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false)
  const [saving, setSaving] = useState<boolean>(false)
  const [localError, setLocalError] = useState<string>('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    setDisplayName(participant.display_name)
    setGroupName(participant.group_name)
    setAvatarUrl(participant.avatar_url ?? null)
    setLocalError('')
  }, [open, participant.display_name, participant.group_name, participant.avatar_url])

  if (!open) return null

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
    if (saving || uploadingAvatar) return
    const trimmedName = displayName.trim()
    if (!trimmedName) {
      setLocalError('姓名或昵称不能为空')
      return
    }

    setSaving(true)
    setLocalError('')
    try {
      await onSave({
        display_name: trimmedName,
        group_name: groupName.trim() || '现场观众',
        avatar_url: avatarUrl,
      })
      onClose()
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : '保存失败，请重试')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="修改个人信息"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving && !uploadingAvatar) {
          onClose()
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 60,
        background: 'rgba(8, 3, 6, 0.72)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px 16px calc(20px + env(safe-area-inset-bottom, 0px))',
      }}
    >
      <div
        className="velvet-rim-card"
        style={{
          width: '100%',
          maxWidth: 388,
          borderRadius: 20,
          padding: '22px 20px',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            marginBottom: 16,
          }}
        >
          <div>
            <h2 style={{ fontSize: 17, fontWeight: 700 }}>修改个人信息</h2>
            <div style={{ fontSize: 11, color: 'var(--on-surface-variant)', marginTop: 2 }}>
              编号 {participant.lucky_number}
            </div>
          </div>
          <button
            type="button"
            disabled={saving || uploadingAvatar}
            onClick={onClose}
            className="btn btn-ghost"
            style={{ width: 32, height: 32, padding: 0, borderRadius: 999, fontSize: 18 }}
            aria-label="关闭弹窗"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
              aria-label="更换个人头像"
            >
              <ParticipantAvatar
                displayName={displayName.trim() || participant.display_name}
                avatarUrl={avatarUrl}
                seed={`${participant.lucky_number}-${displayName.trim() || participant.display_name}`}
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

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>姓名 / 昵称</span>
            <input
              placeholder="请输入姓名或昵称"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              style={{ height: 42 }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 5, fontSize: 12 }}>
            <span style={{ color: 'var(--on-surface-variant)' }}>部门 / 班级 / 战队</span>
            <input
              placeholder="选填"
              maxLength={24}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              style={{ height: 42 }}
            />
          </label>

          {localError && <div style={{ color: 'var(--danger)', fontSize: 13 }}>{localError}</div>}

          <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
            <button
              type="button"
              disabled={saving || uploadingAvatar}
              onClick={onClose}
              className="btn btn-secondary"
              style={{ flex: 1, height: 42, borderRadius: 10 }}
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving || uploadingAvatar}
              className="btn btn-primary"
              style={{ flex: 1.4, height: 42, borderRadius: 10 }}
            >
              {uploadingAvatar ? '头像上传中...' : saving ? '保存中...' : '保存修改'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
