import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath, URL } from 'node:url'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Absolute imports: import Button from '@/components/ui/Button'
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    // Proxy API calls to Django in development — avoids CORS issues
    proxy: {
      '/api': {
        target: process.env.OBRIX_API || 'http://localhost:8000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
