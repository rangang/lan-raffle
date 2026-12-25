import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// NOTE: 将 three 独立拆包，配合路由级 React.lazy 确保手机端 H5 首屏绝不加载 3D 引擎，Gzip 严格 < 120KB
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8765',
      '/ws': {
        target: 'ws://127.0.0.1:8765',
        ws: true,
      },
    },
  },
  build: {
    target: 'es2020',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'stage-three-vendor'
          }
          if (id.includes('node_modules/qrcode')) {
            return 'stage-qr-vendor'
          }
          if (id.includes('node_modules/react')) {
            return 'core-react-vendor'
          }
          return undefined
        },
      },
    },
  },
})
