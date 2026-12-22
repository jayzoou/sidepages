import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join, dirname, basename } from 'node:path'
import { build, createServer, preview } from 'vite'
export const framework = process.env.SIDEPAGES_FRAMEWORK || 'react'
export const isVue = framework === 'vue'
export const ext = isVue ? '.vue' : '.tsx'
export const { default: frameworkPlugin } = await import('@vitejs/plugin-' + framework)
const { default: pages } = await import('sidepages/' + framework)

export const help = {
  ...(isVue
    ? {
        'src/static-pages/help.vue': `<script setup>import './help.css'
        import logo from './mark.svg'</script>
        <template><Teleport to="head"><title>Help</title></Teleport><main><h1>Help</h1><img :src="logo" alt="" /></main></template>`,
        'src/static-pages/404.vue': '<template><p>Custom missing</p></template>',
      }
    : {
        'src/static-pages/404.tsx': 'export default () => <p>Custom missing</p>',
        'src/static-pages/help.tsx': `import './help.css'
    import logo from './mark.svg'
    export default () => <main><title>Help</title><h1>Help</h1><img src={logo} alt="" /></main>`,
      }),
  'src/static-pages/help.css': 'h1 { color: teal }',
  'src/static-pages/mark.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"/>',
}
export const home = isVue
  ? { 'src/static-pages/index.vue': '<template><h1>Home</h1></template>' }
  : { 'src/static-pages/index.tsx': 'export default () => <h1>Home</h1>' }
export const spa = {
  'index.html':
    '<!doctype html><html><head><title>SPA</title></head><body><div id="app"></div><script type="module" src="/main.tsx"></script></body></html>',
  'main.tsx': isVue
    ? `import {createApp,h} from 'vue'
    window.localStorage.getItem('token')
    createApp({render:()=>h('h1','App')}).mount('#app')`
    : `import {createRoot} from 'react-dom/client'
    window.localStorage.getItem('token')
    createRoot(document.getElementById('app')).render(<h1>App</h1>)`,
}

export async function fixture(t, files, options = {}, base = '/', extraPlugins = []) {
  const root = await mkdtemp(join(process.cwd(), '.sidepages-test-'))
  t.after(() => rm(root, { force: true, recursive: true, maxRetries: 3 }))
  for (const [file, source] of Object.entries(files)) {
    const path = join(root, file)
    await mkdir(dirname(path), { recursive: true })
    await writeFile(path, source)
  }
  const builds = []
  // Concurrent temporary apps would otherwise share the parent package's optimizer cache.
  const cacheDir = process.env.SIDEPAGES_TEST_CACHE
    ? join(process.env.SIDEPAGES_TEST_CACHE, basename(root))
    : join(root, 'node_modules/.vite')
  const config = () => ({
    root,
    base,
    configFile: false,
    cacheDir,
    logLevel: 'silent',
    build: { assetsInlineLimit: 0 },
    plugins: [
      ...extraPlugins,
      frameworkPlugin(),
      pages(options),
      {
        name: 'count-builds',
        apply: 'build',
        config(_, env) {
          builds.push(env.isSsrBuild ? 'ssr' : 'client')
        },
      },
    ],
  })
  return {
    root,
    cacheDir,
    builds,
    read: (file) => readFile(join(root, 'dist', file), 'utf8'),
    build: (overrides = {}) => {
      const options = config()
      return build({ ...options, build: { ...options.build, ...overrides } })
    },
    server: (dev, proxy) => start(config(), dev, proxy),
  }
}

export async function start(config, dev = false, proxy) {
  const address = { host: '127.0.0.1', port: 0, proxy }
  const server = dev
    ? await (await createServer({ ...config, server: address })).listen()
    : await preview({ ...config, preview: address })
  const origin = 'http://127.0.0.1:' + server.httpServer.address().port
  return { origin, watcher: server.watcher, close: () => server.close() }
}
