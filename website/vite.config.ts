import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({
  base: '/sidepages/',
  plugins: [
    react(),
    pages({
      mode: 'hybrid',
      spa: { scope: '/demo/app/' },
      hydrate: ['/demo/calculator/', '/zh/demo/calculator/'],
    }),
  ],
})
