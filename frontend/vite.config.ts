import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// NOTE: 将 three、gsap、qrcode 与控制台重型 UI 原语独立拆包，配合路由级 React.lazy 确保手机端 H5 首屏绝不加载大屏引擎与控制台组件库，Gzip 严格 < 120KB
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:8765',
      '/media': 'http://127.0.0.1:8765',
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
          if (/[\\/]node_modules[\\/]three[\\/]/.test(id)) {
            return 'stage-three-vendor'
          }
          if (/[\\/]node_modules[\\/]gsap[\\/]/.test(id)) {
            return 'stage-motion-vendor'
          }
          if (/[\\/]node_modules[\\/]qrcode[\\/]/.test(id)) {
            return 'stage-qr-vendor'
          }
          if (
            /[\\/]node_modules[\\/](@radix-ui|lucide-react|sonner|class-variance-authority)[\\/]/.test(
              id,
            )
          ) {
            return 'console-ui-vendor'
          }
          if (/[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/.test(id)) {
            return 'core-react-vendor'
          }
          return undefined
        },
      },
    },
  },
})
