import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles/global.css'

// NOTE: 严格使用路由级懒加载，使手机访问 #/m 时绝不下载大屏 Three.js 与控制台模块
const MobilePage = lazy(() => import('./pages/mobile-page'))
const StagePage = lazy(() => import('./pages/stage-page'))
const ConsolePage = lazy(() => import('./pages/console-page'))

/**
 * 顶层 Hash 路由分发器，按需加载手机端、大屏端与导播控制台视图
 * @returns 当前路由对应的页面组件
 */
function AppRouter() {
  const [hash, setHash] = useState<string>(() => window.location.hash || '#/console')

  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash || '#/console')
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  if (hash.startsWith('#/m')) {
    return <MobilePage />
  }
  if (hash.startsWith('#/stage')) {
    return <StagePage />
  }
  return <ConsolePage />
}

const rootEl = document.getElementById('root')
if (rootEl) {
  createRoot(rootEl).render(
    <StrictMode>
      <Suspense fallback={<div style={{ padding: 28, textAlign: 'center' }}>加载视图中...</div>}>
        <AppRouter />
      </Suspense>
    </StrictMode>,
  )
}
