import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

interface QrJoinOverlayProps {
  joinUrl: string
  participantCount: number
  visible: boolean
}

/**
 * 本地纯离线生成入场二维码，并附带无外网局域网 Wi-Fi 保持连接防切 5G 流量引导提示
 * @param props 入池地址、当前人数与显隐开关
 * @returns 大屏右下角常驻或可折叠的扫码引导卡片
 */
export function QrJoinOverlay({ joinUrl, participantCount, visible }: QrJoinOverlayProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('')

  useEffect(() => {
    let active = true
    if (!joinUrl) {
      setQrDataUrl('')
      return
    }
    QRCode.toDataURL(joinUrl, { width: 210, margin: 1 })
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

  return (
    <aside
      style={{
        position: 'fixed',
        right: 28,
        bottom: 28,
        width: 260,
        background: 'rgba(21, 28, 51, 0.94)',
        border: '2px solid var(--accent-gold)',
        borderRadius: 18,
        padding: 16,
        textAlign: 'center',
        zIndex: 30,
      }}
    >
      <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--accent-gold)', marginBottom: 8 }}>
        扫码加入奖池 ({participantCount} 人)
      </div>
      {qrDataUrl && (
        <img
          src={qrDataUrl}
          alt="局域网扫码入池二维码"
          style={{ width: 190, height: 190, borderRadius: 10, background: '#fff', padding: 6 }}
        />
      )}
      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 8, wordBreak: 'break-all' }}>
        {joinUrl}
      </div>
      <div
        style={{
          marginTop: 10,
          padding: '6px 8px',
          background: 'rgba(245, 185, 66, 0.14)',
          borderRadius: 8,
          fontSize: 12,
          lineHeight: 1.45,
          color: '#fde68a',
        }}
      >
        连入现场 Wi-Fi 后若提示无法上网，请选择【保持连接 / 仍使用此网络】，并用系统相机或浏览器扫码
      </div>
    </aside>
  )
}
