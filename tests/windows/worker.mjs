import { createServer, build } from 'vite'
import { createRequire } from 'node:module'
import { realpathSync } from 'node:fs'
import { mkdir, writeFile, readFile, mkdtemp, rm, rename, unlink } from 'node:fs/promises'
import { join, basename, relative } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import assert from 'node:assert/strict'

const [cwd, path, base] = process.argv.slice(2)
assert.equal(realpathSync.native(base), realpathSync.native(process.cwd()))
const adapter = createRequire(import.meta.resolve('sidepages/react'))
const compiled = createRequire(join(realpathSync.native(base), 'package.json'))
const pair = { cwd, path, reactIdentity: adapter('react') === compiled('react') }
console.log(
  'MODULES',
  JSON.stringify({ ...pair, adapter: adapter.resolve('react'), compiled: compiled.resolve('react') }),
)

async function serve(config, check) {
  const server = await createServer({ ...config, server: { host: '127.0.0.1', port: 0 } })
  try {
    await server.listen()
    const get = (url) =>
      fetch('http://127.0.0.1:' + server.httpServer.address().port + url, {
        signal: AbortSignal.timeout(12000),
      })
    await check(server, get)
  } finally {
    await server.close()
  }
}
for (const framework of ['react', 'vue']) {
  const vue = framework === 'vue'
  const { default: plugin } = await import('@vitejs/plugin-' + framework)
  const { default: pages } = await import('sidepages/' + framework)
  const root = await mkdtemp(join(base, 'probe-'))
  const options = { root, logLevel: 'silent', configFile: false, cacheDir: join(root, 'node_modules/.vite') }
  try {
    await writeFile(
      join(root, 'index.html'),
      '<main>Existing SPA</main><script type="module" src="/main.js"></script>',
    )
    await writeFile(join(root, 'main.js'), 'document.body.dataset.loaded="yes"')
    await mkdir(join(root, 'pages'))
    await writeFile(
      join(root, vue ? 'pages/note.vue' : 'pages/note.tsx'),
      vue
        ? '<script setup>import {ref} from "vue"; const x=ref("State")</script><template><p>{{x}}</p></template>'
        : 'import {useState} from "react";export default function Note(){const [x]=useState("State"); return <p>{x}</p>}',
    )
    for (const side of [false, true]) {
      const config = () => ({
        ...options,
        plugins: [plugin(), ...(side ? [pages({ dir: 'pages', hydrate: true })] : [])],
      })
      const row = { ...pair, framework, side }
      await serve(config(), async (server, get) => {
        const client = await get('/@vite/client')
        row.client = client.status
        row.js = (await client.text()).includes('createHotContext')
        const spa = await get('/dashboard')
        row.spa = spa.status === 200 && (await spa.text()).includes('Existing SPA')
        if (side) {
          const r = await get('/note/')
          row.static = r.status
          row.state = (await r.text()).includes('<p>State</p>')
        }
      })
      try {
        await build(config())
        row.built =
          !side || (await readFile(join(root, 'dist/note/index.html'), 'utf8')).includes('<p>State</p>')
      } catch (e) {
        row.built = false
        row.error = e.message.slice(0, 340)
      }
      console.log('CONTROL', JSON.stringify(row))
      if (cwd === 'long' && path === 'long') assert.ok(row.spa && row.js && row.built && (!side || row.state))
    }
  } finally {
    await rm(root, { force: true, recursive: true, maxRetries: 3 })
  }

  // Same sequence as mdx.test.mjs. Observe rapid second writes separately from path spelling.
  if (cwd !== path) continue
  for (const pause of [0, 250]) {
    let passed = 0
    const failures = []
    for (let i = 0; i < 8; i++) {
      const root = await mkdtemp(join(base, 'mdx-'))
      const dir = join(root, 'pages')
      const file = join(dir, 'new.mdx')
      const moved = join(dir, 'moved.mdx')
      const events = []
      await mkdir(dir)
      await writeFile(join(dir, 'index.mdx'), '# Start')
      try {
        await serve(
          {
            ...options,
            root,
            cacheDir: join(root, 'node_modules/.vite'),
            plugins: [plugin(), pages({ mdx: true, mode: 'static', dir: 'pages' })],
          },
          async (server, get) => {
            server.watcher.on('all', (event, source) => {
              if (source.endsWith('.mdx')) events.push([event, basename(source)])
            })
            let last
            async function wait(url, status, text = '') {
              for (let n = 0; n < 80; n++) {
                const r = await get(url)
                const body = await r.text()
                last = [r.status, body.includes('Created'), body.includes('Modified')]
                if (r.status === status && body.includes(text)) return true
                await delay(50)
              }
              const watched = Object.entries(server.watcher.getWatched()).some(
                ([key, files]) => !relative(key, dir) && files.includes('new.mdx'),
              )
              failures.push({ i, url, status, text, last, watched, events })
              return false
            }
            if (!(await wait('/', 200, 'Start')) || !(await wait('/new/', 404))) return
            await writeFile(file, '# Created')
            if (!(await wait('/new/', 200, 'Created'))) return
            if (pause) await delay(pause)
            await writeFile(file, '# Modified')
            if (!(await wait('/new/', 200, 'Modified'))) return
            await rename(file, moved)
            if (!(await wait('/moved/', 200, 'Modified')) || !(await wait('/new/', 404))) return
            await unlink(moved)
            if (await wait('/moved/', 404)) passed++
          },
        )
      } finally {
        await rm(root, { recursive: true, force: true, maxRetries: 3 })
      }
    }
    console.log('TIMING', JSON.stringify({ cwd, framework, pause, passed, failures }))
    if (failures.length)
      console.warn(
        '::warning::MDX failures ' + framework + ' ' + cwd + ' ' + pause + 'ms: ' + failures.length,
      )
  }
}
