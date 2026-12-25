import { type FormEvent, useState } from 'react'

interface JoinApplyFormProps {
  sessionTitle: string
  allowJoin: boolean
  requirePin: boolean
  onSubmit: (data: {
    display_name: string
    group_name: string
    identifier_code: string
    entry_pin?: string
  }) => Promise<void>
}

/**
 * 手机端纯离线扫码主动入池申请表单
 * @param props 场次入池控制参数与提交回调
 * @returns 入池表单视图
 */
export function JoinApplyForm({
  sessionTitle,
  allowJoin,
  requirePin,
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
    <div style={{ maxWidth: 420, margin: '28px auto', padding: '0 16px' }}>
      <div
        style={{
          background: 'var(--bg-panel)',
          borderRadius: 16,
          padding: 24,
          border: '1px solid var(--border-subtle)',
        }}
      >
        <h1 style={{ fontSize: 22, marginBottom: 8, color: 'var(--accent-gold)' }}>
          {sessionTitle}
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 20 }}>
          连入现场局域网即可免安装参与抽奖与实时互动游戏
        </p>

        {!allowJoin ? (
          <div style={{ padding: 16, background: 'var(--bg-card)', borderRadius: 10 }}>
            当前主持人已暂停新成员入池，请留意大屏通知。
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <input
              placeholder="姓名 / 昵称（必填）"
              maxLength={24}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
            <input
              placeholder="部门 / 班级 / 战队（选填）"
              maxLength={24}
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
            />
            <input
              placeholder="工号 / 学号 / 手机号后4位或小票号（选填）"
              maxLength={24}
              value={identifierCode}
              onChange={(e) => setIdentifierCode(e.target.value)}
            />
            {requirePin && (
              <input
                placeholder="请输入大屏公布的四位数字口令"
                maxLength={4}
                inputMode="numeric"
                value={entryPin}
                onChange={(e) => setEntryPin(e.target.value)}
              />
            )}
            {localError && (
              <div style={{ color: 'var(--accent-red)', fontSize: 13 }}>{localError}</div>
            )}
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '14px 0',
                fontSize: 16,
                background: 'var(--accent-gold)',
                color: '#111827',
              }}
            >
              {submitting ? '正在进入奖池...' : '立即加入抽奖池'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
