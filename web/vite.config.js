import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Forwards /api/* to the local WiFi helper (server/wifi-server.mjs) so the
    // browser can fetch real WiFi data with no CORS setup needed.
    proxy: {
      '/api': 'http://localhost:5175',
    },
  },
})
