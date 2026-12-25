import { useCallback, useState } from 'react'

/**
 * 封装 Tauri v2 原生副屏投影投放能力；在普通浏览器联调环境下平滑回退至独立弹窗
 * @returns 大屏窗口投放状态与触发方法
 */
export function useDualScreen() {
  const [stageOpened, setStageOpened] = useState<boolean>(false)

  const launchStageScreen = useCallback(async () => {
    const isTauriEnv = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
    if (isTauriEnv) {
      const { invoke } = await import('@tauri-apps/api/core')
      await invoke('open_stage_on_secondary_monitor')
      setStageOpened(true)
      return
    }
    window.open(`${window.location.origin}/#/stage`, 'lan_raffle_stage', 'width=1280,height=720')
    setStageOpened(true)
  }, [])

  return { stageOpened, launchStageScreen }
}
