import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({
  cacheDir: 'node_modules/.vite',
  optimizeDeps: { include: ['react-router-dom'] },
  plugins: [
    react(),
    pages({
      mode: 'static',
      dir: 'pages',
      mdx: true,
      document: { lang: 'en' },
      resolvePage({ path }) {
        return path === '/'
          ? { wrap: 'src/site.tsx', head: { title: 'Notebook' } }
          : { head: { title: 'Help' } }
      },
      hydrate: ['/'],
    }),
  ],
})
