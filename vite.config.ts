import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// A relative base, so the built site works at the root of a domain and
// equally under a sub-path such as /bonsai-simulator/ on GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [vue()],
  resolve: { alias: { '~': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: { port: 5180, strictPort: false },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 }
})
