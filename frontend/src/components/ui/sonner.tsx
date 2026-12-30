import { Toaster as SonnerToaster, type ToasterProps } from 'sonner'

/**
 * 贴合暗黑盛典皮肤的全局 Toast 容器（仅在导播控制台挂载，零入侵手机端体积）
 */
function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      theme="dark"
      position="top-right"
      richColors
      closeButton
      toastOptions={{
        style: {
          background: 'var(--surface-high)',
          border: '1px solid var(--border-subtle)',
          color: 'var(--on-surface)',
          backdropFilter: 'blur(16px)',
          borderRadius: '12px',
          fontSize: '13px',
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
