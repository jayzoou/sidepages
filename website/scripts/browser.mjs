import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright-core'
import { target, publishedManifest } from './target.mjs'

const live = process.argv.includes('--live')
const engine = process.argv.slice(2).find((s) => s !== '--live') || 'chromium'
const manifest = live ? await publishedManifest() : JSON.parse(readFileSync('dist/sidepages.json'))
const browser = await { chromium, firefox, webkit }[engine].launch()
const site = await target()
const errors = []
async function open(width, javaScriptEnabled = true) {
  const p = await browser.newPage({
    viewport: { width, height: 850 },
    javaScriptEnabled,
    colorScheme: width === 768 ? 'dark' : 'light',
  })
  p.setDefaultTimeout(live ? 30000 : 5000)
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (msg) => {
    if (msg.type() === 'error' && !msg.text().includes('404')) errors.push(msg.text().slice(0, 250))
  })
  p.on('response', (res) => {
    if (res.status() >= 400 && !res.url().endsWith('/missing/')) errors.push(res.status() + ' ' + res.url())
  })
  p.on('requestfailed', (r) => errors.push('failed ' + r.url()))
  return p
}
async function fit(p) {
  const width = await p.evaluate(async () => {
    await document.fonts.ready
    return document.documentElement.scrollWidth - window.innerWidth
  })
  if (width > 0) errors.push(p.url() + ' overflows by ' + width + 'px at ' + p.viewportSize().width)
}
async function visit(p, path, status = 200) {
  const res = await p.goto(site.url + path)
  assert.equal(res.status(), status, path)
  assert.equal(p.url(), site.url + path, path)
  await p.waitForSelector('h1')
  await fit(p)
  assert.equal(await p.locator('title').count(), 1, path)
}
async function click(p, selector, path) {
  await p.locator(selector).click()
  await p.waitForURL(site.url + path)
}
async function output(p, value) {
  await p.waitForFunction((text) => document.querySelector('output')?.textContent === text, value)
}
try {
  console.log(engine, browser.version())
  for (const width of [390, 1280, 320, 768]) {
    const p = await open(width)
    let js = 0
    p.on('request', (r) => {
      if (r.resourceType() === 'script') js++
    })
    for (const path of Object.keys(manifest.pages)) {
      if (path.endsWith('/calculator/')) continue
      await visit(p, path.slice(1))
      assert.equal(await p.locator('[data-mode="static"]').count(), 1)
      const zh = path.startsWith('/zh/')
      assert.equal(await p.locator('html').getAttribute('lang'), zh ? 'zh-CN' : 'en')
      assert.equal(
        await p.locator('[data-lang]').getAttribute('href'),
        manifest.base + (zh ? path.slice(4) : 'zh' + path),
      )
      assert.equal(
        await p.locator('link[rel=canonical]').getAttribute('href'),
        new URL(path.slice(1), new URL(manifest.base, process.env.SITE_ORIGIN || 'https://jayzoou.github.io'))
          .href,
      )
      if (path.endsWith('/benchmarks/')) {
        const content = await p.locator('.bench').innerText()
        for (const n of ['707 B', '144 B', '438 B', '120 B', '1.61 s', '1.19 s', '12.46 s', '11.07 s'])
          assert.ok(content.includes(n), n)
      }
    }
    await visit(p, 'missing/', 404)
    assert.equal(await p.locator('[data-mode="error"]').count(), 1)
    assert.equal(js, 0)
    await p.close()
    console.log(width + 'px static pages and 404, 0 script requests')
  }
  for (const prefix of ['', 'zh/']) {
    const p = await open(390)
    await visit(p, prefix)
    const bytes = await p.evaluate(() =>
      ['navigation', 'resource']
        .flatMap((t) => performance.getEntriesByType(t))
        .reduce((sum, e) => sum + e.transferSize, 0),
    )
    console.log(prefix || '/', bytes, 'bytes including resources (Resource Timing)')
    if (engine === 'chromium') assert.ok(bytes > 0 && bytes < 80 * 1024)
    await p.locator('.mobile summary').click()
    await click(p, '.mobile a[href*="/examples/"]', prefix + 'examples/')
    await visit(p, prefix + 'demo/calculator/')
    await output(p, '$36')
    await p.waitForLoadState('networkidle')
    await p.locator('.counter button:last-child').click()
    await output(p, '$48')
    await p.locator('.calc input').check()
    await output(p, '$480')
    await click(p, '.after a', prefix + 'docs/hydration/')
    await p.close()
  }
  const p = await open(390, false)
  await visit(p, '')
  await click(p, '[data-lang]', 'zh/')
  await click(p, '[data-lang]', '')
  await click(p, '.hero .button', 'docs/getting-started/')
  await click(p, '[data-lang]', 'zh/docs/getting-started/')
  await p.locator('.small-nav summary').click()
  await click(p, '.small-nav a[href*="/docs/hydration/"]', 'zh/docs/hydration/')
  await visit(p, 'zh/demo/calculator/')
  await output(p, '$36')
  await visit(p, 'zh/blog/')
  await click(p, 'a[href*="one-template-many-posts"]', 'zh/blog/one-template-many-posts/')
  await p.setViewportSize({ width: 1280, height: 840 })
  await visit(p, 'docs/api/')
  await click(p, '.toc a[href="#part-2"]', 'docs/api/#part-2')
  await p.close()
  console.log('No-JS navigation, translation, article, table of contents and initial quote verified')
  const app = await open(390)
  let documents = 0
  app.on('request', (r) => {
    if (r.resourceType() === 'document') documents++
  })
  await visit(app, 'demo/app/#/dashboard')
  await app.locator('.dashboard button').click()
  await output(app, '1')
  await click(app, '.dashboard nav a:last-child', 'demo/app/#/settings')
  await click(app, '[data-lang]', 'demo/app/#/zh/settings')
  await app.waitForSelector('html[lang="zh-CN"]')
  assert.equal(documents, 1)
  await app.reload()
  await output(app, '1')
  await app.locator('.dashboard button').click()
  await output(app, '0')
  await click(app, '.dashboard nav a:first-child', 'demo/app/#/zh/dashboard')
  await fit(app)
  assert.equal(documents, 2)
  await click(app, '.after a', 'zh/docs/routing/')
  assert.equal(documents, 3)
  await app.close()
  console.log('React Router views, locale, reload, persistence, reset and return to SSG verified')
  assert.deepEqual([...new Set(errors)], [])
} finally {
  await browser.close()
  site.close()
}
