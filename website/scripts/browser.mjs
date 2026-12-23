import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium, firefox, webkit } from 'playwright-core'
import { target, publishedManifest } from './target.mjs'
import { buildFiles } from './verify.mjs'
import { observePage } from './browser-check.mjs'

const release = JSON.parse(readFileSync('../docs/results/release-1.2.0.json'))
const benchmark = JSON.parse(readFileSync('../docs/results/release-1.1.json'))
const readSamples = (file) =>
  readFileSync('../docs/results/' + file, 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map(JSON.parse)
const standard = readSamples('1.1-standard.ndjson')
const incremental = readSamples('1.1-vue-incremental.ndjson')
function medianTime(rows) {
  assert.equal(rows.length, 5)
  return (rows.map((row) => row.ms).sort((a, b) => a - b)[2] / 1000).toFixed(2) + ' s'
}
const expected = [
  'sidepages@' + release.version,
  'SidePages ' + benchmark.version,
  (release.size / 1024).toFixed(1) + ' KiB',
  ...benchmark.scripts.flatMap((r) => [r.spaDelta + ' B', r.calcDelta + ' B']),
  ...benchmark.paint.flatMap((r) => [r.manualTimes.join(' / ') + ' ms', r.articleTimes.join(' / ') + ' ms']),
  ...['react', 'vue'].flatMap((fw) =>
    ['dynamic', 'individual'].map((kind) =>
      medianTime(
        standard.filter(
          (r) => r.count === 10000 && r.cache === 'cold' && r.framework === fw && r.kind === kind,
        ),
      ),
    ),
  ),
  ...['cold', 'warm', 'edit'].map((cache) => medianTime(incremental.filter((r) => r.cache === cache))),
  '9,999',
]
const live = process.argv.includes('--live')
const engine = process.argv.slice(2).find((s) => s !== '--live') || 'chromium'
const manifest = JSON.parse(readFileSync('dist/sidepages.json'))
const read = buildFiles(manifest)
if (live) await publishedManifest(manifest)
const browser = await { chromium, firefox, webkit }[engine].launch()
const site = await target()
const checks = new WeakMap()
async function closePage(p) {
  await checks.get(p).flush()
  await p.close()
}
const noScriptFirefox = new WeakSet()
async function open(width, javaScriptEnabled = true) {
  const p = await browser.newPage({
    viewport: { width, height: 850 },
    javaScriptEnabled,
    colorScheme: width === 768 ? 'dark' : 'light',
  })
  if (engine === 'firefox' && !javaScriptEnabled) noScriptFirefox.add(p)
  p.setDefaultTimeout(live ? 30000 : 5000)
  checks.set(p, observePage(p, { engine, live, read, revision: process.env.GITHUB_SHA }))
  return p
}
async function fit(p) {
  // Firefox can leave page promises pending when scripts are disabled.
  if (noScriptFirefox.has(p)) await p.waitForLoadState('networkidle')
  else
    await p.evaluate(async () => {
      await document.fonts.ready
    })
  const width = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  if (width > 0) throw Error(p.url() + ' overflows by ' + width + 'px at ' + p.viewportSize().width)
}
async function visit(p, path, status = 200) {
  await checks.get(p).navigate(site.url + path, () => p.goto(site.url + path), status)
  assert.equal(p.url(), site.url + path, path)
  await p.waitForSelector('h1')
  await fit(p)
  assert.equal(await p.locator('title').count(), 1, path)
}
async function click(p, selector, path) {
  const url = site.url + path
  const action = async () => {
    await p.locator(selector).click()
    await p.waitForURL(url)
    await p.waitForLoadState('load')
  }
  if (p.url().split('#')[0] === url.split('#')[0]) await action()
  else await checks.get(p).navigate(url, action)
  await fit(p)
}
async function output(p, value) {
  const result = p.locator('output')
  await result.filter({ hasText: value }).waitFor()
  assert.equal(await result.textContent(), value)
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
      if (path === '/' || path === '/zh/') {
        const readme = readFileSync(zh ? '../docs/zh-CN/quick-start.md' : '../README.md', 'utf8')
        for (const framework of ['react', 'vue']) {
          const blocks = await p.locator('.sample-' + framework + ' pre code').allTextContents()
          assert.equal(blocks.length, 2)
          for (const block of blocks)
            assert.ok(readme.includes(block), framework + ' sample differs from README')
        }
        const times = await p.locator('.proof-bar strong').allTextContents()
        assert.deepEqual(
          times,
          ['react', 'vue'].map((fw) =>
            medianTime(
              standard.filter(
                (r) => r.count === 10000 && r.cache === 'cold' && r.framework === fw && r.kind === 'dynamic',
              ),
            ),
          ),
        )
      }
      if (path.endsWith('/docs/getting-started/')) {
        const quickStart = await p.locator('.prose').textContent()
        for (const item of [
          'sidepages/react',
          'sidepages/vue',
          'help.tsx',
          'help.vue',
          'dist/help/index.html',
        ])
          assert.ok(quickStart.includes(item), path + ' missing ' + item)
      }
      if (path.endsWith('/docs/api/')) {
        const overflow = await p
          .locator('.prose pre')
          .evaluateAll((blocks) => blocks.some((block) => block.scrollWidth > block.clientWidth))
        assert.equal(overflow, false, path + ' code overflow at ' + width)
      }
      if (path.endsWith('/benchmarks/')) {
        await p.locator('.bench summary').click()
        await fit(p)
        const content = await p.locator('.bench').innerText()
        for (const value of expected) assert.ok(content.includes(value), path + ' ' + value)
      }
    }
    await visit(p, 'missing/', 404)
    assert.equal(await p.locator('[data-mode="error"]').count(), 1)
    assert.equal(js, 0)
    await closePage(p)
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
    await closePage(p)
  }
  const p = await open(390, false)
  await visit(p, '')
  for (const framework of ['vue', 'react']) {
    await p.locator('.sample input[value="' + framework + '"]').check()
    assert.ok(await p.locator('.sample-' + framework).isVisible())
    assert.equal(await p.locator('.sample pre:visible').count(), 2)
  }
  await click(p, '[data-lang]', 'zh/')
  await click(p, '[data-lang]', '')
  await click(p, '.hero .button', 'docs/getting-started/')
  await click(p, '[data-lang]', 'zh/docs/getting-started/')
  await click(p, '.prose a[href*="/docs/choosing/"]', 'zh/docs/choosing/')
  await click(p, '[data-lang]', 'docs/choosing/')
  await click(p, '[data-lang]', 'zh/docs/choosing/')
  await p.locator('.small-nav summary').click()
  await click(p, '.small-nav a[href*="/docs/hydration/"]', 'zh/docs/hydration/')
  await visit(p, 'zh/demo/calculator/')
  await output(p, '$36')
  await visit(p, 'zh/blog/')
  await click(p, 'a[href*="one-template-many-posts"]', 'zh/blog/one-template-many-posts/')
  await visit(p, 'zh/docs/api/')
  await p.locator('.page-index summary').click()
  await click(p, '.page-index a[href="#part-2"]', 'zh/docs/api/#part-2')
  await p.setViewportSize({ width: 1280, height: 840 })
  await visit(p, 'docs/api/')
  await click(p, '.toc a[href="#part-2"]', 'docs/api/#part-2')
  await closePage(p)
  console.log('No-JS navigation, translation, article, table of contents and initial quote verified')
  const app = await open(390)
  let documents = 0
  app.on('response', (r) => {
    if (r.request().resourceType() === 'document' && [200, 304].includes(r.status())) documents++
  })
  await visit(app, 'demo/app/#/dashboard')
  await app.locator('.dashboard button').click()
  await output(app, '1')
  await click(app, '.dashboard nav a:last-child', 'demo/app/#/settings')
  await click(app, '[data-lang]', 'demo/app/#/zh/settings')
  await app.waitForSelector('html[lang="zh-CN"]')
  assert.equal(documents, 1)
  await checks.get(app).navigate(app.url(), () => app.reload())
  await output(app, '1')
  await app.locator('.dashboard button').click()
  await output(app, '0')
  await click(app, '.dashboard nav a:first-child', 'demo/app/#/zh/dashboard')
  await fit(app)
  assert.equal(documents, 2)
  await click(app, '.after a', 'zh/docs/routing/')
  assert.equal(documents, 3)
  await closePage(app)
  console.log('React Router views, locale, reload, persistence, reset and return to SSG verified')
} finally {
  await browser.close()
  site.close()
}
