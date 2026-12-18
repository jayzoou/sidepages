import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({
  cacheDir: 'node_modules/.vite',
  plugins: [react(), pages({ staticScopes: ['/help/'], hydrate: ['/calculator/'] })],
})
