import { setDefaultResultOrder } from 'node:dns'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { aiApi } from './server/aiApi.ts'
import { exportApi } from './server/exportApi.ts'
import { motion2dApi } from './server/motion2dApi.ts'
import { projectsApi } from './server/projectsApi.ts'
import { renderApi } from './server/renderApi.ts'
import { subtitleApi } from './server/subtitleApi.ts'
import { mediaToolsApi } from './server/mediaToolsApi.ts'

/** Lokal xizmatlarni (FFmpeg eksport va loyihalarni saqlash) dev va preview serveriga ulaydi. */
function localServices(): Plugin {
  return {
    name: 'editora-local-services',
    configureServer: (server) => {
      server.middlewares.use('/api/export', exportApi)
      server.middlewares.use('/api/projects', projectsApi)
      server.middlewares.use('/api/render', renderApi)
      server.middlewares.use('/api/ai', aiApi)
      server.middlewares.use('/api/subtitles', subtitleApi)
      server.middlewares.use('/api/motion2d', motion2dApi)
      server.middlewares.use('/api/media-tools', mediaToolsApi)
    },
    configurePreviewServer: (server) => {
      server.middlewares.use('/api/export', exportApi)
      server.middlewares.use('/api/projects', projectsApi)
      server.middlewares.use('/api/render', renderApi)
      server.middlewares.use('/api/ai', aiApi)
      server.middlewares.use('/api/subtitles', subtitleApi)
      server.middlewares.use('/api/motion2d', motion2dApi)
      server.middlewares.use('/api/media-tools', mediaToolsApi)
    },
  }
}

// "localhost" IPv4 (127.0.0.1) ga bog'lansin: telefon kabel orqali (adb reverse) shu manzilga ulanadi.
// Server baribir faqat shu kompyuterga ochiq qoladi.
setDefaultResultOrder('ipv4first')

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localServices()],
})
