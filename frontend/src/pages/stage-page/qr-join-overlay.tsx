import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface QrJoinOverlayProps {
  joinUrl: string
  visible: boolean
  guideText?: string
}

/**
 * 本地纯离线生成入场二维码，大屏仅做纯净展示，显隐由主控台统一遥控
 * @param props 入池地址、显隐开关与自定义引导文案
 * @returns 大屏右下角精简扫码卡片
 */
export function QrJoinOverlay({ joinUrl, visible, guideText }: QrJoinOverlayProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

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

  if (!visible || !qrDataUrl) return null

  const trimmedGuide = guideText?.trim()

  return (
    <aside
      className="velvet-rim-card"
      style={{
        position: 'fixed',
        right: 28,
        bottom: 24,
        width: 196,
        borderRadius: 18,
        padding: 12,
        textAlign: 'center',
        zIndex: 30,
      }}
    >
      <div
        style={{
          fontSize: 13,
          fontWeight: 700,
          color: 'var(--primary)',
          marginBottom: 8,
          letterSpacing: 1,
        }}
      >
        扫码加入奖池
      </div>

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

      {trimmedGuide && (
        <div
          style={{
            marginTop: 8,
            fontSize: 11,
            lineHeight: 1.4,
            color: 'var(--secondary)',
          }}
        >
          {trimmedGuide}
        </div>
      )}
    </aside>
  )
}
