import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { fixture, spa, help, isVue } from './fixture.mjs'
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
const heading = (text) => ({ selector: 'h1', text, timeoutMs: 1600 })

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

function asyncApp() {
  const render = isVue
    ? `
 import { createApp, h, ref } from 'vue'
 const state=ref('Empty')
 createApp({render:()=>h('main',{'data-ready':state.value!=='Empty'||undefined},[
   h('h1','Projects'), h('p',state.value)
 ])}).mount('#app')
 const update=value=>state.value=value
 `
    : `
 import { createRoot } from 'react-dom/client'
 const root=createRoot(document.getElementById('app'))
 const update=value=>root.render(<main data-ready={value!=='Empty'||undefined}><h1>Projects</h1><p>{value}</p></main>)
 update('Empty')
 `
  return (
    render +
    `
 const path=location.pathname
 if(path==='/delayed') fetch('/api/list').then(r=>r.text()).then(update)
 else if(path==='/xhr'){
   const xhr=new XMLHttpRequest()
   xhr.open('GET','/api/list')
   xhr.onload=()=>update(xhr.responseText)
   xhr.send()
 }
 else if(path==='/timer') setTimeout(()=>update('Expected'),460)
 else if(path==='/flash') setTimeout(()=>update('Different'),120)
 else if(path==='/alternate'){
   setInterval(()=>update(document.querySelector('p')?.innerText==='Expected'?'Different':'Expected'),90)
 }
 else if(path==='/covered') {
   update('Expected')
   document.head.insertAdjacentHTML('beforeend','<style>body::before{content:"Offline";position:fixed;inset:0;z-index:100;background:white}</style>')
 }
 else if(path==='/poll'){
   update('Expected')
   fetch('/api/long')
 }
 else update('Different')
 `
  )
}

const detail = (text) => ({ selector: 'p', text })
const full = {
  assertions: [{ selector: 'h1', text: 'Projects' }, detail('Expected')],
  timeoutMs: 1300,
  stableMs: 200,
}

test('pending fetch and XHR cannot pass on an early empty state, including on reload', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': asyncApp() })
  const intercept = {
    async newPage() {
      const p = await browser.newPage()
      await p.route('**/api/list', async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 510))
        await route.fulfill({ body: 'Different' })
      })
      return p
    },
  }
  const routes = ['/delayed', '/xhr', '/flash'].map((url) => ({
    url,
    expect: 'spa',
    view: { ...detail('Empty'), timeoutMs: 1200 },
  }))
  const report = await checkRoutes({ dist, browser: intercept, origin, config: { routes } })
  for (const row of report.results) {
    assert.equal(row.issues.length, 2)
    for (const view of row.browser) {
      assert.equal(view.status, 200)
      assert.deepEqual(view.assertions, ['text'])
      assert.equal(view.matchesView, false)
    }
  }
})

test('readiness and all markers must hold together, including after refresh and with background polling', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': asyncApp() })
  const ready = 'main[data-ready]'
  const routes = [
    ['/timer', { ...full, ready }],
    ['/stale', { ...full, ready }],
    ['/stale', { ...full, ready: '#never' }],
    ['/alternate', full],
    ['/poll', { ...full, ready }],
    ['/poll', full],
  ].map(([url, view]) => ({ url, view, expect: 'spa' }))
  const intercept = {
    async newPage() {
      const p = await browser.newPage()
      await p.route('**/api/long', () => {})
      return p
    },
  }
  const report = await checkRoutes({ dist, browser: intercept, origin, config: { routes } })
  assert.deepEqual(
    report.results.map((r) => r.issues.length),
    [0, 2, 2, 2, 0, 2],
  )
  for (const view of report.results[1].browser) assert.deepEqual(view.assertions, ['ok', 'text'])
  assert.match(report.results[2].issues.join(), /not ready/)
  assert.match(report.results[5].issues.join(), /pending requests/)
  assert.doesNotMatch(JSON.stringify(report), /Expected|Different|#never/)
})

test('an overlay above correct text is detected without clicking, and screenshots require an explicit callback', async (t) => {
  const { dist, browser, origin } = await open(t, { 'main.tsx': asyncApp() })
  const capture = []
  const routes = ['/timer', '/covered', '/covered'].map((url, i) => ({
    url,
    expect: 'spa',
    view: { ...full, unobstructed: i !== 1 },
  }))
  const report = await checkRoutes({
    dist,
    browser,
    origin,
    config: { routes },
    screenshot: async (page, index, action) => {
      capture.push([index, action])
      return 'example.png'
    },
  })
  assert.deepEqual(
    report.results.map((r) => r.issues.length),
    [0, 0, 2],
  )
  assert.deepEqual(capture, [
    [3, 'open'],
    [3, 'reload'],
  ])
  for (const result of report.results[2].browser) {
    assert.equal(result.screenshot, 'example.png')
    assert.deepEqual(result.assertions, ['covered', 'covered'])
  }
})

test('a matching static view cannot hide a browser-only hydration entry failure', async (t) => {
  const site = await fixture(t, { ...spa, ...help }, { hydrate: ['/help/'] }, '/site/')
  await site.build()
  const server = await site.server(false)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const rule = { url: '/help', expect: 'static', hydrate: true, view: heading('Help') }
  async function run(mode, strict = false) {
    const intercepted = {
      async newPage() {
        const page = await browser.newPage()
        let count = 0
        if (mode !== 'ok')
          await page.route('**/assets/sidepages-*.js', async (route) => {
            if (mode === 'blocked') return route.abort()
            if (mode === 'reload' && !count++) return route.continue()
            if (mode === 'comment') {
              const response = await route.fetch()
              return route.fulfill({
                response,
                body: Buffer.concat([await response.body(), Buffer.from('\n/* edge */\n')]),
              })
            }
            return route.fulfill({
              status: 200,
              contentType: mode === 'mime' ? 'text/html' : 'text/javascript',
              body: '/* empty */',
            })
          })
        return page
      },
    }
    return checkRoutes({
      dist: join(site.root, 'dist'),
      origin: server.origin,
      browser: intercepted,
      config: { routes: [rule], deployment: { scriptComments: ['edge'] } },
      strict,
    })
  }
  const control = await run('ok')
  assert.ok(control.ok, JSON.stringify(control.results[0]))
  for (const mode of ['empty', 'mime', 'blocked', 'reload']) {
    const row = (await run(mode)).results[0]
    assert.ok(row.entries[0].responses[0].matchesBuild)
    assert.ok(row.browser.every((v) => v.status === 200 && v.matchesView))
    assert.equal(row.issues.length, mode === 'reload' ? 1 : 2)
    assert.match(row.issues.at(-1), /reload.*hydration entry/)
  }
  const allowed = await run('comment')
  assert.ok(allowed.ok, JSON.stringify(allowed.results[0]))
  assert.ok(allowed.warnings.some((w) => w.kind === 'script-comment'))
  assert.equal((await run('comment', true)).ok, false)
})
