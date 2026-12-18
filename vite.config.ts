import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { exportApi } from './server/exportApi.ts'
import { projectsApi } from './server/projectsApi.ts'
import { renderApi } from './server/renderApi.ts'

/** Lokal xizmatlarni (FFmpeg eksport va loyihalarni saqlash) dev va preview serveriga ulaydi. */
function localServices(): Plugin {
  return {
    name: 'editora-local-services',
    configureServer: (server) => {
      server.middlewares.use('/api/export', exportApi)
      server.middlewares.use('/api/projects', projectsApi)
      server.middlewares.use('/api/render', renderApi)
    },
    configurePreviewServer: (server) => {
      server.middlewares.use('/api/export', exportApi)
      server.middlewares.use('/api/projects', projectsApi)
      server.middlewares.use('/api/render', renderApi)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), localServices()],
})
