import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [vue()],
  server: { port: 5174 },
  // three.js comes in its own chunk, after the page is already readable...
  build: { chunkSizeWarningLimit: 900 },
})
