import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { fixture, spa, help } from './fixture.mjs'
import { router, settings, worker } from './router-fixture.mjs'
import { checkRoutes } from '../scripts/check/index.mjs'
import { verifyView } from '../scripts/check/verify.mjs'

async function open(t, files) {
  const site = await fixture(t, { ...spa, ...help, ...files })
  await site.build()
  const server = await site.server(false)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  return { dist: join(site.root, 'dist'), browser, origin: server.origin }
}
const heading = (text) => ({ selector: 'h1', text })

test('in-app Settings works but refresh gets a static 200, reported before deployment', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': router(false), ...settings })
  const config = { routes: [{ url: '/settings', expect: 'spa' }] }
  const report = await checkRoutes({ dist, config })
  assert.equal(report.ok, false)
  assert.equal(report.results[0].redirect, '/settings/')
  assert.equal(report.results[0].prediction.file, 'settings/index.html')
  const page = await browser.newPage()
  await page.goto(origin + '/dashboard')
  await page.getByText('Account').click()
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  assert.equal((await page.reload()).status(), 200)
  assert.equal(await page.locator('h1').innerText(), 'Public')
})

test('identical SPA shells pass HTTP, browser distinguishes a wrong 200 after mount and reload', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': router(true) })
  const config = {
    routes: [
      { url: '/#/settings', expect: 'spa', view: heading('Settings') },
      { url: '/#/lost', expect: 'spa', view: heading('Settings') },
    ],
  }
  const report = await checkRoutes({ dist, config, browser, origin })
  assert.equal(report.ok, false)
  for (const row of report.results) {
    assert.equal(row.responses[0].matchesBuild, true)
    assert.deepEqual(
      row.browser.map((r) => r.status),
      [200, 200],
    )
  }
  assert.deepEqual(report.results[0].issues, [])
  assert.deepEqual(
    report.results[1].browser.map((r) => r.matchesView),
    [false, false],
  )
  assert.match(report.results[1].issues.join(), /wrong rendered view/)
})

test('old worker serves the SPA for Help with status 200 while direct HTTP still passes', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': router(false), 'public/sw.js': worker })
  const rule = { url: '/help/?src=app#faq', expect: 'static', text: 'Help', view: heading('Help') }
  const report = await checkRoutes({ dist, config: { routes: [rule] }, origin, browser })
  assert.ok(report.ok, JSON.stringify(report))
  const page = await browser.newPage()
  await page.goto(origin + '/dashboard')
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/sw.js')
    await navigator.serviceWorker.ready
  })
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const observed = { issues: [] }
  await verifyView(
    page,
    origin,
    { start: '/help/?src=app', final: '/help/?src=app', hash: '#faq' },
    rule,
    observed,
  )
  assert.equal(observed.browser[0].worker, true)
  assert.equal(observed.browser[0].status, 200)
  assert.match(observed.issues.join(), /wrong rendered view.*Service Worker/)
})
