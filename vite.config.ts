import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { exportApi } from './server/exportApi.ts'

/** Lokal FFmpeg eksport xizmatini dev va preview serveriga ulaydi. */
function exportService(): Plugin {
  return {
    name: 'editora-export',
    configureServer: (server) => void server.middlewares.use('/api/export', exportApi),
    configurePreviewServer: (server) => void server.middlewares.use('/api/export', exportApi),
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), exportService()],
})
