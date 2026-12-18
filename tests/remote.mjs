import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { createInterface } from 'node:readline'
import { appendFileSync } from 'node:fs'
import { framework } from './fixture.mjs'
import { deploymentCases, replay } from './replay.mjs'

const origin = new URL(process.argv[2])
if (
  origin.protocol !== 'https:' ||
  !origin.hostname.endsWith('.chatgpt.site') ||
  origin.href !== origin.origin + '/'
)
  throw Error('Expected HTTPS Sites origin')
const input = createInterface({ input: process.stdin, terminal: false })
console.log('Ready for private validation')
const token = await new Promise((resolve) => input.once('line', resolve))
input.close()
if (!token) throw Error('No token')
const log = process.argv[3]

const browser = await chromium.launch()
try {
  const page = await browser.newPage({ serviceWorkers: 'block' })
  await page.route('**/*', (route) =>
    new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort(),
  )
  await page.setExtraHTTPHeaders({ 'OAI-Sites-Authorization': 'Bearer ' + token })
  const landing = await page.goto(origin.href + '?check=' + Date.now())
  assert.equal(landing.status(), 200)
  assert.equal(await page.locator('strong').innerText(), 'SidePages 1.0')
  for (const spec of deploymentCases()) {
    const key = framework + '-' + spec.name
    await page.setExtraHTTPHeaders({ 'OAI-Sites-Authorization': 'Bearer ' + token, 'X-SidePages-Case': key })
    const request = async (url, { method, headers }) => {
      assert.equal(new URL(url).origin, origin.origin)
      // Fetch hides the initial redirect from page JS. Inspect its HTTP response
      // while also checking that the browser follows it to a live document.
      const [res, final] = await Promise.all([
        page.waitForResponse((r) => r.url() === url && r.request().method() === method, { timeout: 18000 }),
        page.evaluate(
          async ({ url, method, accept }) => {
            const response = await fetch(url, {
              method,
              headers: { accept },
              cache: 'no-store',
              signal: AbortSignal.timeout(15000),
            })
            const body = await response.text()
            return { url: response.url, status: response.status, body }
          },
          { url, method, accept: headers.accept },
        ),
      ])
      const h = new Headers(res.headers())
      const code = res.status()
      assert.equal(h.get('x-sidepages-case'), key, url + ' status ' + code)
      if (code === 308) {
        assert.equal(final.status, 200)
        assert.equal(final.url, new URL(h.get('location'), origin).href)
      }
      return new Response(code === 308 || !final.body ? null : final.body, { status: code, headers: h })
    }
    await replay(
      spec,
      origin.origin,
      {},
      (record) => {
        appendFileSync(log, JSON.stringify({ framework, ...record }) + '\n')
      },
      request,
    )
    if (spec.name === 'A') {
      await page.goto(origin.origin + '/dashboard?tab=2')
      await page.getByText('项目控制台').waitFor({ timeout: 6000 })
      await page.reload()
      await page.getByText('项目控制台').waitFor({ timeout: 6000 })
      assert.equal(page.url(), origin.origin + '/dashboard?tab=2')
    }
    if (spec.name === 'sub') {
      const reader = await browser.newPage({ javaScriptEnabled: false })
      await reader.route('**/*', (route) =>
        new URL(route.request().url()).origin === origin.origin ? route.continue() : route.abort(),
      )
      await reader.setExtraHTTPHeaders({
        'OAI-Sites-Authorization': 'Bearer ' + token,
        'X-SidePages-Case': key,
      })
      await reader.goto(origin.origin + '/site/help/')
      assert.equal(await reader.locator('h1').innerText(), 'Help')
      await reader.close()
    }
    console.log(key, 'passed')
  }
} finally {
  await browser.close()
}
