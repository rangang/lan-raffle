import { type FormEvent, useState } from 'react'
import { SparkIcon } from '../../components/icons'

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
  }) => Promise<void>
}

/**
 * 手机端纯离线扫码主动入池申请表单（绛红丝绒电子请柬视觉）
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
  const [submitting, setSubmitting] = useState<boolean>(false)
  const [localError, setLocalError] = useState<string>('')

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (submitting) return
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
        <div style={{ textAlign: 'center', marginBottom: 22 }}>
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
          <div className="mono" style={{ fontSize: 11, letterSpacing: 3, color: 'var(--primary)', marginBottom: 4 }}>
            INVITATION · LAN PASS
          </div>
          <h1 className="champagne-text" style={{ fontSize: 22, fontWeight: 800 }}>
            {sessionTitle}
          </h1>
          <p style={{ fontSize: 12, color: 'var(--on-surface-variant)', marginTop: 6 }}>
            {welcomeText?.trim() || '免安装直连局域网 · 入池后锁屏熄屏资格永久保留'}
          </p>
        </div>

        {!allowJoin ? (
          <div
            className="velvet-surface"
            style={{ padding: 18, borderRadius: 12, textAlign: 'center', color: 'var(--on-surface-variant)' }}
          >
            当前主持人已暂停新成员入池，请留意大屏通知。
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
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
              placeholder="工号 / 学号 / 手机号后4位或小票号（选填）"
              maxLength={24}
              value={identifierCode}
              onChange={(e) => setIdentifierCode(e.target.value)}
              style={{ height: 44 }}
            />
            {requirePin && (
              <input
                className="mono"
                placeholder="请输入大屏公布的四位数字口令"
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
              disabled={submitting}
              className="btn btn-primary"
              style={{ height: 46, fontSize: 15, borderRadius: 12, marginTop: 6 }}
            >
              {submitting ? '正在签发入场凭证...' : '立即加入盛典奖池'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
