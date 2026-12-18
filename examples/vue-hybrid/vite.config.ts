import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import pages from 'sidepages/vue'

export default defineConfig({
  cacheDir: 'node_modules/.vite',
  plugins: [vue(), pages({ staticScopes: ['/help/'], hydrate: ['/calculator/'] })],
})
