import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface QrJoinOverlayProps {
  joinUrl: string
  participantCount: number
  visible: boolean
  guideText?: string
}

/**
 * 本地纯离线生成入场二维码，采用 Stitch 变体 B 绛红丝绒微光卡片并附带无外网 Wi-Fi 保持连接引导
 * @param props 入池地址、当前人数、显隐开关与自定义引导文案
 * @returns 大屏右下角可折叠扫码引导浮层
 */
export function QrJoinOverlay({ joinUrl, participantCount, visible, guideText }: QrJoinOverlayProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [collapsed, setCollapsed] = useState<boolean>(false)

  useEffect(() => {
    let active = true
    if (!joinUrl) {
      setQrDataUrl('')
      return undefined
    }
    QRCode.toDataURL(joinUrl, {
      width: 196,
      margin: 1,
      color: { dark: '#14070B', light: '#FAF3F0' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url)
      })
      .catch(() => {
        if (active) setQrDataUrl('')
      })
    return () => {
      active = false
    }
  }, [joinUrl])

  if (!visible) return null

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => setCollapsed(false)}
        className="velvet-rim-card btn"
        style={{
          position: 'fixed',
          right: 28,
          bottom: 24,
          zIndex: 30,
          borderRadius: 999,
          padding: '8px 16px',
          color: 'var(--primary)',
        }}
      >
        展开扫码入池 ({participantCount} 人)
      </button>
    )
  }

  return (
    <aside
      className="velvet-rim-card"
      style={{
        position: 'fixed',
        right: 28,
        bottom: 24,
        width: 216,
        borderRadius: 18,
        padding: 14,
        textAlign: 'center',
        zIndex: 30,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 8,
        }}
      >
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--primary)' }}>
          扫码加入奖池
        </span>
        <button
          type="button"
          onClick={() => setCollapsed(true)}
          className="btn-ghost"
          style={{
            border: 'none',
            borderRadius: 6,
            padding: '2px 6px',
            fontSize: 11,
            color: 'var(--on-surface-variant)',
          }}
        >
          收起
        </button>
      </div>

      {qrDataUrl && (
        <img
          src={qrDataUrl}
          alt="局域网扫码入池二维码"
          style={{
            width: 156,
            height: 156,
            borderRadius: 12,
            background: '#faf3f0',
            padding: 6,
            display: 'block',
            margin: '0 auto',
          }}
        />
      )}

      <div
        className="mono"
        style={{
          fontSize: 10,
          color: 'var(--on-surface-variant)',
          marginTop: 8,
          wordBreak: 'break-all',
        }}
      >
        {joinUrl}
      </div>

      <div
        style={{
          marginTop: 8,
          padding: '6px 8px',
          background: 'rgba(245, 208, 169, 0.1)',
          border: '1px solid rgba(245, 208, 169, 0.25)',
          borderRadius: 8,
          fontSize: 11,
          lineHeight: 1.45,
          color: 'var(--secondary)',
        }}
      >
        {guideText?.trim() || '连入无外网 Wi-Fi 提示无法上网时，请选择【保持连接】'}
      </div>
    </aside>
  )
}
