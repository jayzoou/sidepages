import { gzipSync } from 'node:zlib'
import { readFile, readdir, writeFile, unlink } from 'node:fs/promises'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { build } from 'vite'
import { chromium } from 'playwright-core'
import { fixture, start, framework, isVue, frameworkPlugin, ext, spa, help, home } from './fixture.mjs'

async function browserTest(run) {
  const browser = await chromium.launch()
  try {
    await run(browser)
  } finally {
    await browser.close()
  }
}

for (const base of ['/site/', '/'])
  for (const dev of [true, false])
    test(
      base + ' ' + (dev ? 'dev' : 'preview') + ' ' + framework + ' Router and static page round trip',
      async () => {
        const config = {
          base,
          root: join(process.cwd(), 'examples/' + framework + '-hybrid'),
          logLevel: 'silent',
        }
        if (!dev) await build(config)
        const server = await start(config, dev)
        try {
          await browserTest(async (browser) => {
            const root = server.origin + base
            const page = await browser.newPage()
            page.setDefaultTimeout(5000)
            const errors = [],
              requests = []
            page.on('pageerror', (e) => errors.push(String(e)))
            page.on('request', (r) => requests.push(r))
            page.on('response', (res) => {
              if (res.status() >= 400) errors.push(res.status() + ' ' + res.url())
            })
            page.on('requestfailed', (r) => errors.push(r.url() + ' ' + r.failure()?.errorText))
            await page.goto(root + 'dashboard?tab=2')
            assert.deepEqual(errors, [])
            await page.getByText('计数 0').click()
            await page.getByText('计数 1').waitFor()
            await page.reload()
            await page.getByText('计数 1').waitFor()
            await page.getByText('应用设置').click()
            await page.waitForURL(root + 'settings')
            await page.getByText('返回控制台').click()
            await page.waitForURL(root + 'dashboard')
            await page.getByText('帮助文档').click()
            await page.waitForURL(root + 'help/')
            assert.equal(await page.title(), '帮助文档 · SidePages')
            await page.locator('summary').click()
            assert.ok(await page.locator('details p').isVisible())
            await page.goBack()
            await page.getByText('计数 1').waitFor()
            assert.deepEqual(errors, [])
            const direct = await browser.newPage()
            const scripts = []
            direct.on('request', (r) => {
              if (r.resourceType() === 'script') scripts.push(r.url())
            })
            await direct.goto(root + 'help/')
            assert.equal(
              await direct.locator('body').evaluate((el) => getComputedStyle(el).color),
              'rgb(25, 62, 52)',
            )
            if (isVue) {
              assert.equal(
                await direct.locator('details').evaluate((el) => getComputedStyle(el).borderRadius),
                '12px',
              )
              const reader = await browser.newPage({ javaScriptEnabled: false })
              await reader.goto(root + 'help/')
              await reader.getByText('刷新后保留计数').click()
              assert.equal(await reader.title(), '刷新后保留计数')
              await reader.getByText('全部帮助').click()
              assert.equal(await reader.title(), '帮助文档 · SidePages')
            }
            if (!dev) {
              const manifest = JSON.parse(await readFile(join(config.root, 'dist/sidepages.json'), 'utf8'))
              for (const [path, file] of Object.entries(manifest.pages)) {
                const html = await readFile(join(config.root, 'dist', file), 'utf8')
                if (path === '/calculator/') {
                  assert.match(html, /id="sidepages-root"/)
                  assert.equal(html.match(/<script type="module"/g)?.length, 1)
                  continue
                }
                assert.doesNotMatch(html, /<script|modulepreload|sidepages-root/)
                const fresh = await browser.newPage()
                fresh.on('request', (r) => {
                  if (r.resourceType() === 'script') scripts.push(r.url())
                })
                const res = await fresh.goto(root + path.slice(1))
                assert.equal(res.status(), 200)
                assert.equal(await fresh.locator('h1').count(), 1)
                await fresh.close()
              }
              assert.deepEqual(scripts, [])
            }
            const calculator = await browser.newPage()
            calculator.setDefaultTimeout(5000)
            const errorsOnCalc = []
            calculator.on('console', (msg) => {
              if (['warning', 'error'].includes(msg.type())) errorsOnCalc.push(msg.text())
            })
            calculator.on('pageerror', (e) => errorsOnCalc.push(e.message))
            calculator.on('response', (res) => {
              if (res.status() >= 400) errorsOnCalc.push(res.url())
            })
            await calculator.goto(root + 'help/')
            await calculator.getByText('费用计算器').click()
            await calculator.waitForURL(root + 'calculator/')
            await calculator.getByText('3 人 · 每月 ¥60').waitFor()
            await calculator.getByText('增加一人').click()
            await calculator.getByText('4 人 · 每月 ¥80').waitFor()
            await calculator.getByText('减少一人').click()
            await calculator.getByText('3 人 · 每月 ¥60').waitFor()
            const siblingScripts = []
            calculator.on('request', (r) => {
              if (r.resourceType() === 'script') siblingScripts.push(r.url())
            })
            await calculator.getByText('帮助文档').click()
            await calculator.waitForURL(root + 'help/')
            assert.deepEqual(errorsOnCalc, [])
            if (!dev) assert.deepEqual(siblingScripts, [])
            await direct.getByText('返回控制台').click()
            await direct.waitForURL(root + 'dashboard')
            await direct.getByText('计数 0').waitFor()
            assert.ok(requests.some((r) => r.resourceType() === 'script'))
          })
        } finally {
          await server.close()
        }
      },
    )

if (!isVue)
  test('pure site remains readable and navigable with JavaScript disabled', async () => {
    const config = { root: join(process.cwd(), 'examples/static-blog'), logLevel: 'silent' }
    await build(config)
    const dist = join(config.root, 'dist')
    const files = (await readdir(dist, { recursive: true })).map((file) => file.replaceAll('\\', '/'))
    const manifest = JSON.parse(await readFile(join(dist, 'sidepages.json'), 'utf8'))
    assert.ok(!files.some((file) => /\.[cm]?js$|\.data\.ts$|posts\.json$/.test(file)))
    for (const [url, file] of Object.entries(manifest.pages)) {
      const html = await readFile(join(dist, file), 'utf8')
      assert.doesNotMatch(html, /<script|modulepreload/)
      for (const [, href] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
        const target = new URL(href, 'https://test.invalid' + url).pathname
        assert.ok(files.includes(manifest.pages[target] ?? target.slice(1)), target)
      }
    }
    const server = await start(config)
    try {
      await browserTest(async (browser) => {
        const page = await browser.newPage({ javaScriptEnabled: false })
        page.setDefaultTimeout(5000)
        await page.goto(server.origin)
        const posts = JSON.parse(await readFile(join(config.root, 'src/posts.json'), 'utf8'))
        const reader = await browser.newPage()
        const scripts = []
        reader.on('request', (r) => {
          if (r.resourceType() === 'script') scripts.push(r.url())
        })
        assert.ok(posts.length >= 2)
        assert.equal(Object.keys(manifest.pages).length, posts.length + 1)
        for (const post of posts) {
          await reader.goto(server.origin + '/blog/' + post.slug + '/')
          assert.equal(await reader.title(), post.title)
          assert.deepEqual(scripts, [])
          await page.getByRole('heading', { name: post.title }).click()
          await page.waitForURL('**/blog/' + post.slug + '/')
          assert.equal(await page.title(), post.title)
          assert.equal(await page.locator('meta[name=description]').getAttribute('content'), post.description)
          assert.ok((await page.locator('article').innerText()).includes(post.paragraphs[0]))
          await page.getByText('返回笔记').click()
          await page.getByText('开发笔记').waitFor()
        }
      })
    } finally {
      await server.close()
    }
  })

function vueLazyPage(color) {
  return `<script setup>import './${color}.css'
    import Shared from '../Shared.vue'</script><template><Shared/></template>`
}

test('shared lazy styles survive either page order, no SPA JS on either page', async (t) => {
  await browserTest(async (browser) => {
    for (const order of [
      ['alpha', 'beta'],
      ['beta', 'alpha'],
    ]) {
      const site = await fixture(t, {
        'index.html': '<div id="root"></div><script type="module" src="/main.js"></script>',
        'main.js': "document.querySelector('#root').textContent='SPA'",

        'src/static-pages/alpha.css': '.card { color:red }',
        'src/static-pages/beta.css': '.card { color:blue }',
        ...(isVue
          ? {
              'src/static-pages/a.vue': vueLazyPage(order[0]),
              'src/static-pages/b.vue': vueLazyPage(order[1]),
              'src/Shared.vue': `<script setup>
            import {defineAsyncComponent} from 'vue'
            const Card=defineAsyncComponent(()=>import('./Card.vue'))
            </script><template><Card/></template>`,
              'src/Card.vue':
                '<template><div class="card">Shared</div></template><style scoped>.card{padding:23px}</style>',
            }
          : {
              'src/static-pages/a.tsx':
                "import './" + order[0] + ".css'; export { default } from '../shared'",
              'src/static-pages/b.tsx':
                "import './" + order[1] + ".css'; export { default } from '../shared'",
              'src/shared.tsx':
                "import {lazy} from 'react'; const Card=lazy(()=>import('./Card')); export default ()=><Card/>",
              'src/Card.tsx': "import './shared.css'; export default ()=><div className='card'>Shared</div>",
              'src/shared.css': '.card { padding:23px }',
            }),
      })
      await site.build()
      const server = await site.server(false)
      try {
        for (const [i, name] of order.entries()) {
          const page = await browser.newPage()
          const scripts = []
          page.on('request', (r) => {
            if (r.resourceType() === 'script') scripts.push(r.url())
          })
          await page.goto(server.origin + (i === 0 ? '/a/' : '/b/'))
          const styles = await page
            .locator('.card')
            .evaluate((el) => [getComputedStyle(el).color, getComputedStyle(el).padding])
          assert.deepEqual(styles, [name === 'alpha' ? 'rgb(255, 0, 0)' : 'rgb(0, 0, 255)', '23px'])
          assert.deepEqual(scripts, [])
          await page.close()
        }
      } finally {
        await server.close()
      }
    }
  })
})

test('G03: SPA login and initial JS match vanilla Vite after adding a data-driven blog', async (t) => {
  const site = await fixture(t, {
    'index.html': '<div id="root"></div><script type="module" src="/main.tsx"></script>',
    ...(isVue
      ? {
          'main.tsx':
            "import {createApp} from 'vue'; import App from './App.vue'; createApp(App).mount('#root')",
          'App.vue': `<script setup>
        import {ref} from 'vue'
        const user=ref(sessionStorage.getItem('user'))
        const name=ref('')
        function login(){user.value=name.value;sessionStorage.setItem('user',name.value)}
        </script><template><main v-if="user">Welcome {{ user }}</main>
        <form v-else @submit.prevent="login"><input v-model="name" name="name"/><button>Sign in</button></form></template>`,
          'src/static-pages/blog/[slug].vue': `<script setup>defineProps(['title'])</script><template><h1>{{title}}</h1></template>`,
        }
      : {
          'main.tsx': `
      import {createRoot} from 'react-dom/client'
      import {useState} from 'react'
      function App(){
        const [user,setUser]=useState(sessionStorage.getItem('user'))
        if(user) return <main>Welcome {user}</main>
        return <form onSubmit={e=>{e.preventDefault();const name=new FormData(e.currentTarget).get('name');sessionStorage.setItem('user',name);setUser(name)}}>
          <input name="name"/><button>Sign in</button>
        </form>
      }
      createRoot(document.getElementById('root')).render(<App/>)
    `,
          'src/static-pages/blog/[slug].tsx': 'export default ({title})=><h1>{title}</h1>',
        }),
    'src/static-pages/blog/[slug].data.ts':
      "export const getStaticPaths=()=>[{params:{slug:'one'},props:{title:'SSG_CONTENT_ONLY'}}]",
  })
  await browserTest(async (browser) => {
    const sizes = []
    for (const hybrid of [false, true]) {
      const config = {
        root: site.root,
        configFile: false,
        logLevel: 'silent',
        plugins: [frameworkPlugin()],
        build: { assetsInlineLimit: 0 },
      }
      if (hybrid) await site.build()
      else await build(config)
      const server = hybrid ? await site.server(false) : await start(config, false)
      try {
        const page = await browser.newPage()
        page.setDefaultTimeout(5000)
        const requests = []
        page.on('response', (res) => {
          if (res.request().resourceType() === 'script') requests.push(res)
        })
        await page.goto(server.origin + '/login')
        await page.locator('input').fill('Jay')
        await page.getByText('Sign in').click()
        await page.getByText('Welcome Jay').waitFor()
        const scripts = await Promise.all(requests.map((req) => req.body()))
        assert.ok(scripts.length > 0)
        for (const js of scripts) assert.ok(!js.includes('SSG_CONTENT_ONLY'))
        sizes.push(scripts.reduce((n, js) => n + gzipSync(js).length, 0))
        await page.reload()
        await page.getByText('Welcome Jay').waitFor()
        if (hybrid) {
          await page.goto(server.origin + '/blog/one/')
          await page.getByText('SSG_CONTENT_ONLY').waitFor()
        }
        await page.close()
      } finally {
        await server.close()
      }
    }
    assert.ok(sizes[1] - sizes[0] <= 1024)
    t.diagnostic('SPA first JS gzip bytes (Vite, hybrid): ' + sizes.join(', '))
  })
})

test('pure site: static HTML, styles and ordinary links work under a base with JS disabled', async (t) => {
  const site = await fixture(
    t,
    {
      'pages/index.data.ts': "export const load=()=>({props:{},head:{title:'Guide'}})",
      'pages/[slug].data.ts':
        "export const getStaticPaths=()=>[{params:{slug:'post'},props:{name:'Read me'},head:{title:'Article'}}]",
      ...(isVue
        ? {
            'pages/index.vue': `<script setup>import './site.css'</script><template><a href="./post/">Open</a></template>`,
            'pages/[slug].vue': `<script setup>defineProps(['name'])</script><template><h1>{{ name }}</h1><a href="../">Home</a></template>`,
          }
        : {
            'pages/index.tsx': `import './site.css'; export default ()=><a href="./post/">Open</a>`,
            'pages/[slug].tsx': `export default ({name})=><><h1>{name}</h1><a href="../">Home</a></>`,
          }),
      'pages/site.css': 'a{padding:17px}',
    },
    { mode: 'static', dir: 'pages' },
    '/site/',
  )
  await site.build()
  const files = await readdir(join(site.root, 'dist'), { recursive: true })
  assert.ok(!files.some((file) => /\.[cm]?js$/.test(file)))
  for (const file of files.filter((file) => file.endsWith('.html')))
    assert.doesNotMatch(await site.read(file), /<script|modulepreload/)
  const server = await site.server(false)
  try {
    await browserTest(async (browser) => {
      for (const javaScriptEnabled of [false, true]) {
        const page = await browser.newPage({ javaScriptEnabled })
        const scripts = []
        page.on('request', (r) => {
          if (r.resourceType() === 'script') scripts.push(r.url())
        })
        await page.goto(server.origin + '/site/')
        assert.equal(await page.locator('a').evaluate((el) => getComputedStyle(el).padding), '17px')
        await page.getByText('Open').click()
        await page.waitForURL('**/site/post/')
        assert.equal(await page.title(), 'Article')
        assert.equal(await page.locator('h1').innerText(), 'Read me')
        await page.getByText('Home').click()
        await page.waitForURL('**/site/')
        assert.equal(await page.title(), 'Guide')
        assert.deepEqual(scripts, [])
      }
    })
  } finally {
    await server.close()
  }
})

test('SPA component edits preserve live state and the current document alongside SSG', async (t) => {
  const view = 'src/Counter' + ext
  const source = isVue
    ? `<script setup>import {ref} from 'vue'
   const count=ref(0)</script><template><button @click="count++">Before {{count}}</button></template>`
    : `import {useState} from 'react'
   export default function Counter(){
     const [count,set]=useState(0)
     return <button onClick={()=>set(count+1)}>Before {count}</button>
   }`
  const site = await fixture(
    t,
    {
      ...spa,
      ...help,
      [view]: source,
      'main.tsx': isVue
        ? "import {createApp} from 'vue';import Counter from './src/Counter.vue';createApp(Counter).mount('#app')"
        : "import {createRoot} from 'react-dom/client';import Counter from './src/Counter';createRoot(document.getElementById('app')).render(<Counter/>)",
    },
    { staticScopes: ['/help/'] },
    '/site/',
  )
  const server = await site.server(true)
  try {
    await browserTest(async (browser) => {
      const page = await browser.newPage()
      page.setDefaultTimeout(10000)
      const errors = []
      page.on('pageerror', (err) => errors.push(err.message))
      const connected = page.waitForEvent('console', {
        predicate: (msg) => msg.text().includes('[vite] connected'),
      })
      await page.goto(server.origin + '/site/dashboard')
      await connected
      await page.getByRole('button', { name: 'Before 0' }).click()
      await page.getByRole('button', { name: 'Before 1' }).waitFor()
      await page.evaluate(() => {
        window.sameDocument = true
      })
      await writeFile(join(site.root, view), source.replace('Before', 'After'))
      await page.getByRole('button', { name: 'After 1' }).waitFor()
      assert.equal(await page.evaluate(() => window.sameDocument), true)
      assert.deepEqual(errors, [])
      const helpPage = await fetch(server.origin + '/site/help/')
      assert.equal(helpPage.status, 200)
      assert.match(await helpPage.text(), /<title>Help/)
    })
  } finally {
    await server.close()
  }
})

test('SPA imports custom resources through Vite with and without side pages', async (t) => {
  await browserTest(async (browser) => {
    for (const withPages of [false, true]) {
      const site = await fixture(
        t,
        {
          ...spa,
          ...(withPages ? help : {}),
          'src/query.graphql': 'query Current { name }',
          'main.tsx':
            `import text from './src/query.graphql?raw'
          import url from './src/query.graphql?url'
          window.resource={text,url}
          ` + spa['main.tsx'],
        },
        {},
        '/site/',
      )
      for (const dev of [true, false]) {
        if (!dev) await site.build()
        const server = await site.server(dev)
        try {
          const page = await browser.newPage()
          page.setDefaultTimeout(5000)
          const errors = []
          page.on('response', (r) => {
            if (r.status() >= 400) errors.push(r.url())
          })
          await page.goto(server.origin + '/site/dashboard?raw')
          // A cold Vite optimizer can restart the document on first load.
          if (dev) await page.waitForLoadState('networkidle')
          await page.getByRole('heading', { name: 'App' }).waitFor()
          const resource = await page.evaluate(() => window.resource)
          assert.equal(resource.text, 'query Current { name }')
          assert.match(resource.url, /query.*\.graphql/)
          assert.equal(
            await page.evaluate(() => fetch(window.resource.url).then((r) => r.text())),
            resource.text,
          )
          assert.deepEqual(errors, [])
          await page.close()
        } finally {
          await server.close()
        }
      }
    }
  })
})

test('recovering a missed explicit entry keeps a second SPA tab and its draft alive', async (t) => {
  const source = 'notes/article' + ext
  let added = false
  const site = await fixture(
    t,
    { ...spa, 'notes/seed.txt': '' },
    { entries: () => (added ? [{ source, path: '/article/' }] : []) },
    '/base/',
    [{ name: 'ignore-generated-files', config: () => ({ server: { watch: { ignored: ['**/notes/**'] } } }) }],
  )
  const server = await site.server(true)
  t.after(() => server.close())
  await browserTest(async (browser) => {
    const app = await browser.newPage()
    const doc = await browser.newPage()
    const errors = []
    for (const p of [app, doc]) {
      p.setDefaultTimeout(6000)
      p.on('pageerror', (err) => errors.push(err.message))
    }
    const root = server.origin + '/base/'
    await app.goto(root + 'dashboard?tab=2')
    await doc.goto(root + 'article/')
    for (const p of [app, doc]) {
      await p.getByRole('heading', { name: 'App' }).waitFor()
      await p.waitForLoadState('networkidle')
    }
    app.on('framenavigated', (frame) => errors.push(frame.url()))
    await app.evaluate(() => {
      window.draft = 'unsaved'
    })
    const file = join(site.root, source)
    await writeFile(
      file,
      isVue ? '<template><h1>Article</h1></template>' : 'export default () => <h1>Article</h1>',
    )
    added = true
    await doc.reload()
    await doc.getByRole('heading', { name: 'Article' }).waitFor()
    added = false
    await unlink(file)
    await doc.reload()
    await doc.getByRole('heading', { name: 'App' }).waitFor()
    await doc.waitForLoadState('networkidle')
    assert.equal(app.url(), root + 'dashboard?tab=2')
    assert.equal(await app.evaluate(() => window.draft), 'unsaved')
    assert.deepEqual(errors, [])
  })
})

test('static edits refresh the static document and keep unsaved SPA state under a base', async (t) => {
  const path = 'src/static-pages/'
  const article = path + 'posts/[slug]'
  const site = await fixture(
    t,
    {
      ...spa,
      ...help,
      ...home,
      [article + ext]: isVue
        ? '<script setup>defineProps(["name"])</script><template><h1>{{name}}</h1></template>'
        : 'export default ({name})=><h1>{name}</h1>',
      [article + '.data.ts']: `import {name} from '../../shared'
          export const getStaticPaths=()=>[{params:{slug:'first'}, props:{name}}]`,
      'src/shared.ts': "export const name='Initial'",
    },
    { hydrate: ['/'] },
    '/site/',
  )
  const server = await site.server(true)
  try {
    await browserTest(async (browser) => {
      const app = await browser.newPage()
      const doc = await browser.newPage()
      for (const p of [app, doc]) p.setDefaultTimeout(6000)
      const root = server.origin + '/site/'
      await app.goto(root + 'dashboard')
      await app.getByText('App', { exact: true }).waitFor()
      await app.waitForLoadState('networkidle')
      const navigations = []
      app.on('framenavigated', (frame) => navigations.push(frame.url()))
      await app.evaluate(() => {
        window.draft = 'unsaved'
      })
      for (const [url, file, before, after] of [
        ['help/', path + 'help' + ext, 'Help', 'Updated'],
        ['', path + 'index' + ext, 'Home', 'New home'],
        ['posts/first/', 'src/shared.ts', 'Initial', 'New post'],
      ]) {
        await doc.goto(root + url)
        await doc.getByRole('heading', { name: before }).waitFor()
        await doc.waitForLoadState('networkidle')
        const source = join(site.root, file)
        await writeFile(source, (await readFile(source, 'utf8')).replaceAll(before, after))
        await doc.getByRole('heading', { name: after }).waitFor()
        await doc.waitForLoadState('networkidle')
        assert.deepEqual(navigations, [])
        assert.equal(await app.evaluate(() => window.draft), 'unsaved')
      }
    })
  } finally {
    await server.close()
  }
})

test('hybrid CSS diagnostics follow actual hydration entries and preserve the configured CSS strategy', async (t) => {
  await browserTest(async (browser) => {
    for (const hydrate of [false, ['/calc/']]) {
      const warnings = []
      const site = await fixture(
        t,
        {
          ...spa,
          'main.tsx': `import './shared.css';import './spa.css'
        document.getElementById('app').innerHTML='<button>Login</button>'
        document.querySelector('button').onclick=e=>e.target.textContent='Signed in'`,
          'shared.css': 'button{padding:12px}',
          'spa.css': 'button{color:green}',
          'src/static-pages/calc.css': '.calc button{color:red}',
          ['src/static-pages/calc' + ext]: isVue
            ? `<script setup>import '../../shared.css';import './calc.css';import {ref} from 'vue';const n=ref(0)</script>
            <template><div class="calc"><button @click="n++">{{n}}</button></div></template>`
            : `import '../../shared.css';import './calc.css';import {useState} from 'react'
            export default function Calc(){const [n,set]=useState(0);return <div className="calc"><button onClick={()=>set(n+1)}>{n}</button></div>}`,
        },
        { hydrate },
        '/',
        [
          {
            name: 'warnings',
            configResolved(c) {
              if (!c.build.ssr) c.logger.warn = (m) => warnings.push(m)
            },
          },
        ],
      )
      for (const cssCodeSplit of [true, false]) {
        warnings.length = 0
        await site.build({ cssCodeSplit })
        const risk = !!hydrate && !cssCodeSplit
        const cssWarnings = warnings.filter((m) => m.includes('cssCodeSplit'))
        assert.equal(cssWarnings.length, Number(risk))
        if (risk) assert.match(cssWarnings[0], /\/calc\//)
        const server = await site.server(false)
        try {
          const p = await browser.newPage()
          p.setDefaultTimeout(4000)
          const button = p.locator('button')
          await p.goto(server.origin + '/login')
          assert.equal(await button.evaluate((b) => getComputedStyle(b).color), 'rgb(0, 128, 0)')
          assert.equal(await button.evaluate((b) => getComputedStyle(b).padding), '12px')
          const combined = await p.evaluate(() =>
            [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.cssText.includes('.calc'))),
          )
          assert.equal(combined, risk)
          await button.click()
          assert.equal(await button.innerText(), 'Signed in')
          await p.goto(server.origin + '/calc/')
          assert.equal(await button.evaluate((b) => getComputedStyle(b).color), 'rgb(255, 0, 0)')
          await button.click()
          assert.equal(await button.innerText(), hydrate ? '1' : '0')
          await p.close()
        } finally {
          await server.close()
        }
      }
    }
  })
})
