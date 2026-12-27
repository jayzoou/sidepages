import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFile, rename, unlink, utimes } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import mdx from '@mdx-js/rollup'
import { fixture, ext, isVue, framework, spa } from './fixture.mjs'
import { chromium } from 'playwright-core'

const files = {
  'pages/Index.mdx': '# Notebook',
  'pages/a b/Index.mdx': '# Chapter',
  'pages/404.mdx': '# Not found',
  'pages/_parts/header.mdx': '# Fragment',
  'pages/other.spec.mdx': '# Ignore',
  'pages/draft.mdx': '# Omit',
  ['pages/component' + ext]: isVue
    ? '<template><p>Native</p></template>'
    : 'export default ()=> <p>Native</p>',
  'pages/posts/[slug].mdx': '# {props.label}',
  'pages/posts/[slug].data.ts':
    "export const getStaticPaths=()=>['one','two'].map(slug=>({params:{slug},props:{label:slug},head:{title:slug}}))",
  'src/shell.js': isVue
    ? "import {h} from 'vue';export default ({Page,path})=>({setup:(_,ctx)=>()=>h('section',{'data-url':path},[h(Page,ctx.attrs)])})"
    : "import {createElement as h} from 'react';export default ({Page,path})=>props=>h('section',{'data-url':path},h(Page,props))",
  'src/other.js': isVue
    ? "import {h} from 'vue';export default ({Page})=>({render:()=>h('article',h(Page))})"
    : "import {createElement as h} from 'react';export default ({Page})=>()=>h('article',null,h(Page))",
}
const options = { dir: 'pages', mdx: true, mode: 'static' }
// Vite sets NODE_ENV on the first server/build. Run the external JSX dev
// runtime before any builds, then restore the environment for preview.
for (const dev of [true, false])
  for (const external of [false, true])
    test(
      (dev ? 'dev ' : 'preview ') +
        (external ? 'External ' : '') +
        'MDX hybrid preserves SPA, SSR content, scoped styles and a single interactive page under base',
      async (t) => {
        const counter = isVue
          ? '<script setup>import {ref} from "vue";const n=ref(0)</script><template><button @click="n++">{{n}}</button></template><style scoped>button{padding:17px}</style>'
          : 'import {useState} from "react";import "./page.css";export default function Counter(){const [n,set]=useState(0);return <button onClick={()=>set(n+1)}>{n}</button>}'
        let report
        const site = await fixture(
          t,
          {
            ...spa,
            ['Counter' + ext]: counter,
            'page.css': 'button{padding:17px}',
            'pages/calc.mdx': "import Counter from '../Counter" + ext + "'\n\n# Calculate\n\n<Counter />",
            'pages/help.mdx': '# Read **offline**',
          },
          {
            dir: 'pages',
            mdx: external ? 'external' : true,
            hydrate: ['/calc/'],
            onPagesResolved(rows) {
              report = rows
            },
          },
          '/base/',
          external ? [mdx({ jsxImportSource: framework })] : [],
        )
        if (dev && process.env.NODE_ENV === undefined)
          t.after(() => {
            delete process.env.NODE_ENV
          })
        if (!dev) {
          await site.build()
          const item = report.find((row) => row.path === '/calc/')
          assert.ok(item.entry && item.chunks.length && item.css.length)
          assert.match(await site.read('calc/index.html'), /<h1>Calculate<\/h1>/)
          assert.doesNotMatch(await site.read('help/index.html'), /script|modulepreload/)
        }
        const browser = await chromium.launch()
        t.after(() => browser.close())
        const server = await site.server(dev)
        t.after(() => server.close())
        // The first MDX import can invalidate Vite's optimizer and reload other tabs.
        const editor = dev && (await browser.newPage())
        if (editor) {
          await editor.goto(server.origin + '/base/dashboard', { waitUntil: 'networkidle' })
          await editor.getByRole('heading', { name: 'App' }).waitFor()
          await editor.evaluate(() => {
            window.draft = 'unsaved'
          })
        }
        const page = await browser.newPage()
        page.setDefaultTimeout(4000)
        const errors = []
        page.on('pageerror', (e) => errors.push(e.message))
        page.on('console', (m) => {
          if (['error', 'warning'].includes(m.type())) errors.push(m.text())
        })
        const res = await page.goto(server.origin + '/base/calc/')
        if (!res.ok()) assert.fail((await res.text()).slice(0, 1800))
        const button = page.locator('button')
        assert.equal(await button.evaluate((b) => getComputedStyle(b).padding), '17px')
        await button.click()
        await page.getByText('1', { exact: true }).waitFor()
        if (editor) {
          await page.waitForLoadState('networkidle')
          assert.equal(await editor.evaluate(() => window.draft), 'unsaved')
        }
        await page.goto(server.origin + '/base/dashboard')
        assert.equal(await page.locator('h1').innerText(), 'App')
        assert.deepEqual(errors, [])
        await page.close()
      },
    )
test('MDX scan mixes pages, static paths, 404, layouts, data and head without client JS', async (t) => {
  const seen = []
  let report
  const site = await fixture(
    t,
    files,
    {
      ...options,
      wrap: 'src/shell.js',
      resolvePage({ path, source }) {
        seen.push([path, source])
        if (source === 'pages/draft.mdx') return false
        return {
          head: { lang: 'zh-CN', title: 'Default' },
          ...(path === '/' ? { wrap: 'src/other.js' } : {}),
        }
      },
      onPagesResolved(rows) {
        report = rows
      },
    },
    '/base/',
  )
  await site.build()
  assert.deepEqual(site.builds, ['client', 'ssr'])
  assert.equal(seen.length, 6)
  assert.ok(seen.some(([path, file]) => path === '/a%20b/' && file === 'pages/a b/Index.mdx'))
  const map = JSON.parse(await site.read('sidepages.json'))
  assert.deepEqual(Object.keys(map.pages).sort(), [
    '/',
    '/a%20b/',
    '/component/',
    '/posts/one/',
    '/posts/two/',
  ])
  assert.equal(map.notFound, '404.html')
  assert.match(await site.read('index.html'), /<article><h1>Notebook<\/h1>/)
  assert.match(await site.read('component/index.html'), /<p>Native<\/p>/)
  assert.match(await site.read('a b/index.html'), /data-url="\/a%20b\/"/)
  assert.match(await site.read('404.html'), /Not found/)
  for (const slug of ['one', 'two']) {
    const html = await site.read('posts/' + slug + '/index.html')
    assert.ok(html.includes('<h1>' + slug + '</h1>') && html.includes('<title>' + slug + '</title>'), html)
  }
  for (const row of report) {
    const html = await site.read(row.output)
    assert.match(html, /lang="zh-CN"/)
    assert.doesNotMatch(html, /script|modulepreload/)
    assert.equal(row.entry, null)
  }
})
test('external compiler keeps user options, custom index and explicit entries', async (t) => {
  const compiler = () =>
    mdx({
      jsxImportSource: framework,
      remarkPlugins: [
        () => (tree) => {
          tree.children[0].depth = 2
        },
      ],
    })
  for (const discovery of [
    { dir: 'pages', indexNames: ['Home'] },
    { entries: () => [{ source: 'pages/Home.mdx', path: '/' }] },
  ]) {
    const site = await fixture(
      t,
      { 'pages/Home.mdx': '# External' },
      { ...discovery, mdx: 'external', mode: 'static' },
      '/',
      [compiler()],
    )
    await site.build()
    assert.match(await site.read('index.html'), /<h2>External<\/h2>/)
  }
  const duplicate = await fixture(t, files, options, '/', [compiler()])
  await assert.rejects(duplicate.build(), /Duplicate MDX compiler.*external/)
})
test('MDX stays opt-in and rejects collisions and invalid options', async (t) => {
  const legacy = await fixture(t, { ...spa, 'pages/Index.mdx': '# Skipped' }, { dir: 'pages' })
  await legacy.build()
  assert.deepEqual(JSON.parse(await legacy.read('sidepages.json')).pages, {})
  const collision = await fixture(
    t,
    { 'pages/Index.mdx': '# A', ['pages/index' + ext]: files['pages/component' + ext] },
    options,
  )
  await assert.rejects(collision.build(), /Output conflict/)
  for (const [patch, pattern] of [
    [{ mdx: 'auto' }, /mdx/],
    [{ indexNames: ['bad.name'] }, /indexNames/],
    [{ resolvePage: () => ({ path: '/redirect/' }) }, /resolvePage/],
    [{ wrap: '../escape.ts' }, /inside Vite root/],
  ]) {
    const site = await fixture(t, files, { ...options, ...patch })
    await assert.rejects(async () => site.build(), pattern)
  }
})
test('MDX dev refreshes added, edited, renamed and removed sources', async (t) => {
  const site = await fixture(t, { 'pages/index.mdx': '# Start' }, options)
  const server = await site.server(true)
  t.after(() => server.close())
  async function wait(path, status, text = '') {
    for (let i = 0; i < 80; i++) {
      const r = await fetch(server.origin + path)
      const body = await r.text()
      if (r.status === status && body.includes(text)) return
      await delay(50)
    }
    assert.fail(path + ' expected ' + status + ' ' + text)
  }
  const a = join(site.root, 'pages/new.mdx'),
    b = join(site.root, 'pages/moved.mdx')
  await wait('/', 200, 'Start')
  await wait('/new/', 404)
  await writeFile(a, '# Created')
  await wait('/new/', 200, 'Created')
  await writeFile(a, '# Modified')
  await wait('/new/', 200, 'Modified')
  await rename(a, b)
  await wait('/moved/', 200, 'Modified')
  await wait('/new/', 404)
  await unlink(b)
  await wait('/moved/', 404)
})

const noWatch = { name: 'simulate-missed-events', config: () => ({ server: { watch: null } }) }

for (const external of [false, true])
  test(
    'MDX dev detects missed edits with identical size and timestamp' +
      (external ? ' (external, wrapped)' : ''),
    async (t) => {
      let transforms = 0
      const site = await fixture(
        t,
        { ...spa, 'pages/guide.mdx': '# Draft A', 'src/shell.js': files['src/shell.js'] },
        external
          ? {
              mdx: 'external',
              entries: () => [{ path: '/guide/', source: 'pages/guide.mdx', wrap: 'src/shell.js' }],
            }
          : { dir: 'pages', mdx: true, hydrate: true },
        '/base/',
        [
          noWatch,
          ...(external ? [mdx({ jsxImportSource: framework })] : []),
          {
            name: 'count-mdx',
            transform(_, id) {
              if (this.environment.name === 'ssr' && id.endsWith('/guide.mdx')) transforms++
            },
          },
        ],
      )
      const file = join(site.root, 'pages/guide.mdx')
      const stamp = new Date(2025, 0, 1)
      await utimes(file, stamp, stamp)
      const server = await site.server(true)
      t.after(() => server.close())
      const get = async (path = 'guide/', status = 200) => {
        const r = await fetch(server.origin + '/base/' + path)
        const body = await r.text()
        assert.equal(r.status, status, body.slice(0, 400))
        return body
      }
      assert.match(await get(), /<h1>Draft A<\/h1>/)
      if (!external) assert.match(await get('pages/guide.mdx'), /Draft A/)
      await writeFile(file, '# Draft B')
      await utimes(file, stamp, stamp)
      for (const body of await Promise.all([get(), get()])) assert.match(body, /<h1>Draft B<\/h1>/)
      if (!external) assert.match(await get('pages/guide.mdx'), /Draft B/)
      assert.match(await get(), /<h1>Draft B<\/h1>/)
      assert.equal(transforms, 2)
      await writeFile(file, '# {')
      await get('guide/', 500)
      await writeFile(file, '# Draft C')
      assert.match(await get(), /<h1>Draft C<\/h1>/)
      assert.match(await get('dashboard'), /<title>SPA<\/title>/)
    },
  )

test('MDX dev rechecks edits during an in-flight transform', { timeout: 15000 }, async (t) => {
  const started = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const site = await fixture(t, { 'pages/guide.mdx': '# Previous' }, options, '/', [
    noWatch,
    {
      name: 'hold-first-mdx',
      enforce: 'pre',
      async transform(code, id) {
        if (this.environment.name === 'ssr' && id.endsWith('/guide.mdx') && code.includes('Previous')) {
          started.resolve()
          await resume.promise
        }
      },
    },
  ])
  const server = await site.server(true)
  t.after(() => server.close())
  const get = () => fetch(server.origin + '/guide/').then((r) => r.text())
  const first = get()
  await started.promise
  await writeFile(join(site.root, 'pages/guide.mdx'), '# Latest')
  const second = get()
  resume.resolve()
  for (const body of await Promise.all([first, second, get()])) assert.match(body, /<h1>Latest<\/h1>/)
})

test('MDX dev rejects a continuously changing render and recovers on the next stable request', async (t) => {
  let changes = 0
  const site = await fixture(t, { 'pages/guide.mdx': '# Revision 0' }, options, '/', [
    noWatch,
    {
      name: 'change-each-transform',
      async transform(_, id) {
        if (this.environment.name === 'ssr' && id.endsWith('/guide.mdx') && changes < 3)
          await writeFile(id, '# Revision ' + ++changes)
      },
    },
  ])
  const server = await site.server(true)
  t.after(() => server.close())
  const url = server.origin + '/guide/'
  const changing = await fetch(url)
  assert.equal(changing.status, 500)
  assert.match(await changing.text(), /MDX changed repeatedly/)
  const stable = await fetch(url)
  assert.equal(stable.status, 200)
  assert.match(await stable.text(), /<h1>Revision 3<\/h1>/)
})
