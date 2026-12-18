import { gzipSync } from 'node:zlib'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { fixture, start, framework, isVue, frameworkPlugin, ext } from './fixture.mjs'

const amount = { seats: 3, price: 20 }
const manual = isVue
  ? `import {createSSRApp} from 'vue'
  createSSRApp(Page,props).mount(root)`
  : `import {createElement} from 'react'
  import {hydrateRoot} from 'react-dom/client'
  hydrateRoot(root,createElement(Page,props))`

test('G03/G08: compare real SPA and calculator to vanilla Vite and a hand-written entry', async (t) => {
  const source = join(process.cwd(), 'examples', framework + '-hybrid', 'src')
  const files = {
    'index.html': await readFile(join(source, '../index.html'), 'utf8'),
    ['src/static-pages/calculator' + ext]: await readFile(
      join(source, 'static-pages/calculator' + ext),
      'utf8',
    ),
    'src/static-pages/calculator.data.ts': await readFile(
      join(source, 'static-pages/calculator.data.ts'),
      'utf8',
    ),
  }
  for (const file of isVue
    ? ['main.ts', 'Dashboard.vue', 'Settings.vue', 'site.css']
    : ['main.tsx', 'Settings.tsx', 'site.css']) {
    files['src/' + file] = await readFile(join(source, file), 'utf8')
  }
  const config = { hydrate: ['/calculator/'] }
  const site = await fixture(t, files, config)
  const vanilla = () => ({
    root: site.root,
    plugins: [frameworkPlugin()],
    configFile: false,
    logLevel: 'silent',
  })
  const browser = await chromium.launch()
  async function measure(server, route, calc) {
    try {
      const p = await browser.newPage()
      const scripts = []
      const errors = []
      p.on('response', (res) => {
        if (res.request().resourceType() === 'script') scripts.push(res)
      })
      p.on('pageerror', (e) => errors.push(e.message))
      p.on('console', (m) => {
        if (['warning', 'error'].includes(m.type())) errors.push(m.text())
      })
      p.setDefaultTimeout(5000)
      await p.goto(server.origin + route)
      await p.getByText(calc ? '增加一人' : '计数 0').click()
      await p.getByText(calc ? '4 人 · 每月 ¥80' : '计数 1').waitFor()
      assert.deepEqual(errors, [])
      assert.ok(scripts.length)
      const bodies = await Promise.all(scripts.map((r) => r.body()))
      for (const js of bodies) assert.ok(!js.includes(calc ? 'sidepages:count' : '增加一人'))
      await p.close()
      return bodies.reduce((sum, b) => sum + gzipSync(b).length, 0)
    } finally {
      await server.close()
    }
  }
  try {
    await build(vanilla())
    const spa = await measure(await start(vanilla()), '/dashboard', false)
    await site.build()
    assert.deepEqual(site.builds, ['client', 'ssr'])
    const hybrid = await measure(await site.server(false), '/dashboard', false)
    const calc = await measure(await site.server(false), '/calculator/', true)
    const html = await site.read('calculator/index.html')
    const json = html.match(/<script type="application\/json">(.*?)<\/script>/)[1]
    assert.deepEqual(JSON.parse(json), amount)
    await writeFile(
      join(site.root, 'manual.html'),
      html
        .replace(/<link rel="stylesheet"[^>]*>/g, '')
        .replace(/<script type="module" src="[^"]+"/, '<script type="module" src="/manual.js"'),
    )
    await writeFile(
      join(site.root, 'manual.js'),
      `import Page from './src/static-pages/calculator${ext}'
    const root=document.getElementById('sidepages-root')
    const props=JSON.parse(root.nextElementSibling.textContent)
    ${manual}`,
    )
    await build({
      ...vanilla(),
      build: {
        modulePreload: { polyfill: false },
        rolldownOptions: { input: join(site.root, 'manual.html') },
      },
    })
    const hand = await measure(await start(vanilla()), '/manual.html', true)
    t.diagnostic(
      JSON.stringify({
        spa,
        hybrid,
        spaDelta: hybrid - spa,
        hand,
        calc,
        calcDelta: calc - hand,
        jsonBytes: Buffer.byteLength(json),
      }),
    )
    assert.ok(hybrid - spa <= 1024, 'SPA gzip delta: ' + (hybrid - spa))
    assert.ok(calc - hand <= 1024, 'Calculator gzip delta: ' + (calc - hand))
  } finally {
    await browser.close()
  }
})
