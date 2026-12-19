import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import pages from 'sidepages/vue'

export default defineConfig({
  cacheDir: 'node_modules/.vite',
  plugins: [
    vue(),
    pages({
      mode: 'static',
      document: { lang: 'en' },
      entries: async () => [
        { path: '/', source: 'src/Index.vue', wrap: 'src/site.ts', head: { title: 'Notebook' } },
        { path: '/help/', source: 'src/Help.vue', head: { title: 'Help' } },
      ],
      hydrate: ['/'],
    }),
  ],
})
