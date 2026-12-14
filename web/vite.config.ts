import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base './' để chạy được cả trên web (PWA), Android (Capacitor) và Windows (Electron)
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2000 },
})
