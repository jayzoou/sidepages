import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { fixture, ext, isVue } from './fixture.mjs'

// Optional local measurements. Timing noise must not affect functional CI.
test('Cold static article next to an interactive page', async (t) => {
  const body =
    '<main><h1>SidePages</h1><p>' + 'Read this article without JavaScript. '.repeat(110) + '</p></main>'
  const options = { mode: 'static', hydrate: false }
  const site = await fixture(
    t,
    {
      ['src/static-pages/article' + ext]: isVue
        ? `<script setup>import './article.css'</script><template>${body}</template>`
        : `import './article.css';export default ()=>(${body})`,
      'src/static-pages/article.css': 'main{margin:auto;max-width:40rem;font:18px/1.6 system-ui}',
      ['src/static-pages/counter' + ext]: isVue
        ? '<script setup>import {ref} from "vue";const n=ref(0)</script><template><button @click="n++">{{n}}</button></template>'
        : 'import {useState} from "react";export default ()=>{const [n,set]=useState(0);return <button onClick={()=>set(n+1)}>{n}</button>}',
    },
    options,
  )
  await site.build()
  const before = await site.read('article/index.html')
  options.hydrate = ['/counter/']
  await site.build()
  const after = await site.read('article/index.html')
  assert.equal(after, before)
  assert.match(await site.read('counter/index.html'), /sidepages-root/)
  const css = after.match(/href="([^"]+\.css)"/)[1]
  const manual = `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="${css}"></head><body>${body}</body></html>`
  assert.equal(after, manual)
  await writeFile(join(site.root, 'dist', 'manual.html'), manual)
  const server = await site.server(false)
  const browser = await chromium.launch()
  try {
    const samples = { 'manual.html': [], 'article/': [] }
    for (let i = 0; i < 5; i++) {
      const routes = Object.keys(samples)
      for (const route of i % 2 ? routes.reverse() : routes) {
        const page = await browser.newPage()
        const session = await page.context().newCDPSession(page)
        await session.send('Network.enable')
        await session.send('Network.setCacheDisabled', { cacheDisabled: true })
        await session.send('Network.emulateNetworkConditions', {
          offline: false,
          latency: 80,
          downloadThroughput: 500000,
          uploadThroughput: 125000,
        })
        await session.send('Emulation.setCPUThrottlingRate', { rate: 4 })
        const requests = []
        page.on('request', (r) => requests.push(r.resourceType()))
        await page.addInitScript(() => {
          window.cls = 0
          new PerformanceObserver((list) => {
            window.lcp = list.getEntries().at(-1).startTime
          }).observe({ type: 'largest-contentful-paint', buffered: true })
          new PerformanceObserver((list) => {
            for (const event of list.getEntries()) if (!event.hadRecentInput) window.cls += event.value
          }).observe({ type: 'layout-shift', buffered: true })
        })
        await page.goto(server.origin + '/' + route)
        await page.waitForFunction(() => window.lcp > 0, null, { timeout: 5000 })
        const result = await page.evaluate(() => [
          performance.getEntriesByName('first-contentful-paint')[0].startTime,
          window.lcp,
          window.cls,
        ])
        assert.deepEqual(requests, ['document', 'stylesheet'])
        samples[route].push(result)
        await page.close()
      }
    }
    const medians = (rows) => [0, 1].map((index) => rows.map((row) => row[index]).sort((a, b) => a - b)[2])
    const manualTimes = medians(samples['manual.html'])
    const articleTimes = medians(samples['article/'])
    t.diagnostic(JSON.stringify({ bytes: Buffer.byteLength(after), samples, manualTimes, articleTimes }))
    for (const [i, name] of ['FCP', 'LCP'].entries())
      assert.ok(articleTimes[i] <= manualTimes[i] * 1.1, name + ' regression exceeds 10%')
  } finally {
    await browser.close()
    await server.close()
  }
})
