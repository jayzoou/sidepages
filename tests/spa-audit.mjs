// Collect standalone observations after npm run build.
// Run once normally, then with SIDEPAGES_FRAMEWORK=vue. See docs/sidepages-1.2-plan.md.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { build, version } from 'vite'
import { ext, fixture, framework, frameworkPlugin, help, home, isVue, spa, start } from './fixture.mjs'

const cleanups = []
const scope = { after: (fn) => cleanups.push(fn) }
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const browser = await chromium.launch()
const report = {
  sidepages: pkg.version,
  framework,
  vite: version,
  node: process.version,
  chromium: browser.version(),
}

async function observe(site, mode, dev, read, options = {}) {
  const config = {
    root: site.root,
    configFile: false,
    cacheDir: site.cacheDir + '-plain',
    plugins: [frameworkPlugin()],
    logLevel: 'silent',
    build: { assetsInlineLimit: 0, ...options },
  }
  if (!dev) await (mode === 'vite' ? build(config) : site.build(options))
  const server = mode === 'vite' ? await start(config, dev) : await site.server(dev)
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    try {
      return await read(page, server.origin)
    } finally {
      await page.close()
    }
  } finally {
    await server.close()
  }
}

async function request(origin, path) {
  const res = await fetch(origin + path, {
    headers: { accept: 'text/html' },
    redirect: 'manual',
    signal: AbortSignal.timeout(5000),
  })
  const body = await res.text()
  return [res.status, res.headers.get('location') ?? (body.includes('<title>SPA') ? 'SPA' : 'other')]
}

async function modules() {
  const site = await fixture(scope, {
    ...spa,
    ...help,
    'document.graphql': 'query User { name }',
    'main.tsx': "import data from './document.graphql?raw';window.query=data;" + spa['main.tsx'],
  })
  report.raw = {}
  report.paths = {}
  for (const mode of ['vite', 'hybrid']) {
    for (const dev of [true, false]) {
      const key = mode + (dev ? '-dev' : '-preview')
      await observe(site, mode, dev, async (page, origin) => {
        const responses = []
        page.on('response', (r) => {
          if (r.url().includes('document.graphql')) responses.push(r.status())
        })
        await page.goto(origin + '/dashboard')
        report.raw[key] = { responses, executed: await page.evaluate(() => !!window.query) }
        // HTTP classification is separate from JS execution. A 200 response can still be a broken app.
        const results = {}
        for (const path of [
          '/dashboard',
          '/users/jay.z',
          '/@jay',
          '/editor/app.js',
          '/reports/file.pdf',
          '/tags/100%25',
          '/orders/a%2Fb',
          '/help?x=1',
          '/help/desk',
        ])
          results[path] = await request(origin, path)
        report.paths[key] = results
      })
    }
  }
  const mdx = await fixture(
    scope,
    {
      ...spa,
      'src/static-pages/calc.mdx': "import Count from '../../Count" + ext + "'\n\n# Test\n\n<Count/>",
      ['Count' + ext]: isVue
        ? '<script setup>import {ref} from "vue"; const n=ref(0)</script><template><button @click="n++">{{n}}</button></template>'
        : 'import {useState} from "react";export default function Count(){const [n,set]=useState(0);return <button onClick={()=>set(n+1)}>{n}</button>}',
    },
    { mdx: true, hydrate: true },
    '/site/',
  )
  report.mdx = {}
  for (const dev of [true, false]) {
    report.mdx[dev ? 'dev' : 'preview'] = await observe(mdx, 'hybrid', dev, async (page, origin) => {
      const errors = []
      page.on('response', (r) => {
        if (r.status() >= 400) errors.push([new URL(r.url()).pathname, r.status()])
      })
      await page.goto(origin + '/site/calc/')
      // An error overlay can obscure the pre-rendered button. Trigger its DOM event directly.
      await page.locator('button').evaluate((button) => button.click())
      return { errors, afterClick: await page.locator('button').innerText() }
    })
  }
}

function router(hash) {
  const history = hash ? 'createWebHashHistory' : 'createWebHistory'
  const router = hash ? 'HashRouter' : 'BrowserRouter'
  return isVue
    ? `import {createApp,h} from 'vue'
       import {createRouter,${history},RouterView,RouterLink} from 'vue-router'
       const router=createRouter({history:${history}(),routes:[
         {path:'/settings',component:{render:()=>h('h1','Settings')}},
         {path:'/:rest(.*)*',component:{render:()=>h('main',[
           h('h1','Dashboard'),h(RouterLink,{to:'/settings'},()=> 'Account'),
           h('a',{href:'/help/?src=app#faq'},'Help'),h('button','Login')])}}
       ]})
       createApp({render:()=>h(RouterView)}).use(router).mount('#app')`
    : `import {${router},Routes,Route,Link} from 'react-router-dom'
       import {createRoot} from 'react-dom/client'
       createRoot(document.getElementById('app')).render(<${router}><Routes>
         <Route path="/settings" element={<h1>Settings</h1>} />
         <Route path="*" element={<main><h1>Dashboard</h1><Link to="/settings">Account</Link>
           <a href="/help/?src=app#faq">Help</a><button>Login</button></main>} />
       </Routes></${router}>)`
}

// Simulate an existing service worker that returns the app shell for every navigation.
const worker = `self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch('/index.html'))})`
const publicPage = isVue ? '<template><h1>Public</h1></template>' : 'export default ()=><h1>Public</h1>'
const settings = { ['src/static-pages/settings' + ext]: publicPage }

async function navigation() {
  report.router = {}
  for (const mode of ['vite', 'hybrid', 'collision', 'hash', 'hashStaticHome']) {
    const hash = mode.startsWith('hash')
    const site = await fixture(scope, {
      ...spa,
      ...help,
      'main.tsx': router(hash),
      'public/sw.js': worker,
      ...(mode === 'collision' ? settings : {}),
      ...(mode === 'hashStaticHome' ? home : {}),
    })
    await observe(site, mode, false, async (page, origin) => {
      const heading = () => page.locator('h1').innerText()
      await page.goto(origin + (hash ? '/#/settings' : '/dashboard'))
      if (hash) {
        report.router[mode] = await heading()
        return
      }
      await page.getByText('Account').click()
      await page.getByRole('heading', { name: 'Settings' }).waitFor()
      const click = await heading()
      await page.reload()
      report.router[mode] = { click, reload: await heading(), path: new URL(page.url()).pathname }
      if (mode !== 'hybrid') return
      await page.goto(origin + '/dashboard')
      await page.getByText('Help').click()
      const describe = async () => [page.url().slice(origin.length), await heading()]
      const trip = [await describe()]
      await page.goBack()
      trip.push(await describe())
      await page.goForward()
      trip.push(await describe())
      report.roundTrip = trip
      await page.goto(origin + '/dashboard')
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/sw.js')
        await navigator.serviceWorker.ready
      })
      await page.waitForFunction(() => !!navigator.serviceWorker.controller)
      const response = await page.goto(origin + '/help/?src=app#faq')
      report.controlled = {
        worker: response.fromServiceWorker(),
        status: response.status(),
        page: await describe(),
      }
    })
  }
}

async function isolation() {
  report.loginVisible = {}
  for (const hydrate of [false, true]) {
    const site = await fixture(
      scope,
      {
        ...spa,
        'main.tsx': "import './spa.css';" + router(false),
        'spa.css': 'button { color: green }',
        ['src/static-pages/faq' + ext]: isVue
          ? "<script setup>import './faq.css'</script><template><div>FAQ</div></template>"
          : "import './faq.css'; export default ()=> <div>FAQ</div>",
        'src/static-pages/faq.css': 'button { display: none }',
      },
      { hydrate },
    )
    for (const cssCodeSplit of [true, false]) {
      const key = 'hydrate=' + hydrate + ',split=' + cssCodeSplit
      report.loginVisible[key] = await observe(
        site,
        'hybrid',
        false,
        async (page, origin) => {
          await page.goto(origin + '/dashboard')
          const button = page.locator('button')
          await button.waitFor({ state: 'attached' })
          return button.isVisible()
        },
        { cssCodeSplit },
      )
    }
  }
  const site = await fixture(scope, { ...spa, ...help })
  report.staticEdit = await observe(site, 'hybrid', true, async (page, origin) => {
    const connected = page.waitForEvent('console', {
      predicate: (msg) => msg.text().includes('[vite] connected'),
    })
    await page.goto(origin + '/dashboard')
    await connected
    // Let initial dependency optimization and any cold-start navigation finish before editing.
    const app = page.getByRole('heading', { name: 'App' })
    await app.waitFor()
    await page.waitForLoadState('networkidle')
    await app.evaluate(() => {
      window.draft = 'unsaved'
    })
    const reload = page.waitForEvent('load', { timeout: 2000 }).then(
      () => true,
      (error) => {
        if (error.name === 'TimeoutError') return false
        throw error
      },
    )
    const file = 'src/static-pages/help' + ext
    await writeFile(join(site.root, file), help[file].replace('Help', 'Updated'))
    return { reloaded: await reload, draft: await app.evaluate(() => window.draft ?? null) }
  })
}

async function boundaries() {
  report.boundaries = {}
  const cases = [
    ['scoped', { ...spa, ...settings }, { spa: { scope: '/app/' } }, ['/', '/index.html', '/app/login']],
    [
      'assetPage',
      { ...spa, ['src/static-pages/assets/help' + ext]: publicPage },
      {},
      ['/assets/help/', '/assets/help'],
    ],
    ['staticScope', { ...spa, ...help }, { staticScopes: ['/help/'] }, ['/help/desk', '/dashboard']],
    [
      'failedLoader',
      {
        ...spa,
        ...help,
        ['src/static-pages/[slug]' + ext]: publicPage,
        'src/static-pages/[slug].data.ts': "export function getStaticPaths(){throw Error('CMS offline')}",
      },
      {},
      ['/dashboard', '/login', '/help/', '/users/next'],
    ],
  ]
  for (const [id, files, options, urls] of cases) {
    const site = await fixture(scope, files, options)
    // A failed loader also aborts the build. Only inspect its dev request scope.
    for (const dev of id === 'failedLoader' ? [true] : [true, false]) {
      const results = {}
      await observe(site, 'hybrid', dev, async (_page, origin) => {
        for (const path of urls) results[path] = await request(origin, path)
      })
      report.boundaries[id + (dev ? '-dev' : '-preview')] = results
    }
  }
  report.glob = {}
  for (const glob of ["'./src/**/*.ts'", "['./src/**/*.ts', '!./src/static-pages/**']"]) {
    const site = await fixture(scope, {
      ...spa,
      ...help,
      'src/static-pages/help.data.ts': 'export const load=()=>({props:{}})',
      'main.tsx': 'window.entries=import.meta.glob(' + glob + ');' + spa['main.tsx'],
    })
    try {
      await site.build()
      report.glob[glob] = 'built'
    } catch (error) {
      if (!error.message.includes('Build-only data module')) throw error
      report.glob[glob] = 'Build-only data module'
    }
  }
}

try {
  await modules()
  await navigation()
  await isolation()
  await boundaries()
  console.log(JSON.stringify(report))
} finally {
  await browser.close()
  for (const cleanup of cleanups.reverse()) await cleanup()
}
