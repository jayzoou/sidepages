import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, ext, isVue, spa } from './fixture.mjs'
import { mkdir, writeFile, unlink } from 'node:fs/promises'
import { basename, join, relative } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'

const source = 'notes/Index' + ext
const files = {
  [source]: isVue ? '<template><h1>Shared</h1></template>' : 'export default ()=> <h1>Shared</h1>',
  'wrap.js': isVue
    ? "import {h} from 'vue'; export default ({Page,path})=>({render:()=>h('section',{'data-url':path},[h(Page)])})"
    : "import {createElement as h} from 'react'; export default ({Page,path})=>()=>h('section',{'data-url':path},h(Page))",
  'notes/Index.data.ts': 'throw Error("Do not load companions")',
  'public/icon.svg': '<svg/>',
}
test('explicit routes share source, keep distinct wrappers, report client assets and preserve v1', async (t) => {
  let calls = 0
  let report
  const path = '/a%20b/'
  const site = await fixture(
    t,
    files,
    {
      mode: 'static',
      document: { lang: 'en', icon: '/site/icon.svg', viewport: 'width=500' },
      entries: async () => {
        calls++
        return [
          { path: '/', source, wrap: 'wrap.js', head: { lang: 'zh-CN', robots: 'noindex', title: 'A & B' } },
          { path, source, wrap: 'wrap.js' },
          { path: '/%E7%94%B2/', source },
        ]
      },
      hydrate: ['/', path],
      onPagesResolved: (rows) => {
        report = rows
      },
    },
    '/site/',
  )
  await site.build()
  assert.equal(calls, 1)
  assert.deepEqual(site.builds, ['client', 'ssr'])
  assert.deepEqual(JSON.parse(await site.read('sidepages.json')), {
    version: 1,
    base: '/site/',
    pages: { '/': 'index.html', [path]: 'a b/index.html', '/%E7%94%B2/': '甲/index.html' },
    spa: null,
    staticScopes: [],
    notFound: null,
  })
  assert.equal(report.length, 3)
  assert.ok(report[0].entry && report[1].entry && report[0].entry !== report[1].entry)
  assert.equal(report[2].entry, null)
  assert.deepEqual(report[2].chunks, [])
  for (const row of report) {
    assert.equal(row.source, source)
    assert.ok(!JSON.stringify(row).includes(site.root))
    const html = await site.read(row.output)
    assert.ok(html.includes('<h1>Shared</h1>'))
    assert.ok(html.includes('href="/site/icon.svg"'))
    assert.ok(html.includes('content="width=500"'))
    if (row.entry) {
      assert.ok(row.chunks.length)
      assert.ok(html.includes('data-url="' + row.path + '"'))
      assert.ok(html.includes('src="/site/' + row.entry + '"'))
      for (const file of [...row.chunks, ...row.imports]) assert.ok(await site.read(file))
    } else assert.doesNotMatch(html, /script|modulepreload|data-url/)
  }
  const home = await site.read('index.html')
  assert.match(home, /<html lang="zh-CN">/)
  assert.match(home, /<title>A &amp; B<\/title>/)
  assert.match(home, /name="robots" content="noindex"/)
  assert.match(await site.read('a b/index.html'), /<html lang="en">/)
  const dev = await site.server(true)
  try {
    for (const url of ['/', path]) {
      const response = await fetch(dev.origin + '/site' + url)
      const html = await response.text()
      assert.equal(response.status, 200, html.slice(0, 450))
      assert.ok(html.includes('data-url="' + url + '"'), html)
    }
  } finally {
    await dev.close()
  }
})

test('explicit entry validation rejects noncanonical URLs, conflicts, invalid options and private modules', async (t) => {
  for (const [entries, pattern] of [
    [() => ({}), /array/],
    [() => [], /No static pages/],
    [() => [{ source, path: '/bad' }], /canonical/],
    [() => [{ source, path: '/api/private/' }], /Reserved URL/],
    [() => [{ source, path: '/%5Bslug%5D/' }], /concrete/],
    [() => [{ source, path: '/ok/', wrap: '../outside.js' }], /inside Vite root/],
    [() => [{ source: 'notes/Index.data.ts', path: '/' }], /Invalid entry module/],
    [
      () => [
        { source, path: '/Doc/' },
        { source: 'wrap.js', path: '/doc/' },
      ],
      /Output conflict.*Index.*wrap/,
    ],
    [() => [{ source, path: '/', head: { robots: 1 } }], /Invalid head.robots/],
  ]) {
    const site = await fixture(t, files, { mode: 'static', entries })
    await assert.rejects(site.build(), pattern)
  }
  const both = await fixture(t, files, { mode: 'static', dir: 'notes', entries: () => [] })
  await assert.rejects(async () => both.build(), /entries.*dir/)
})

test('custom file types are diagnosed without breaking empty hybrid mode', async (t) => {
  const files = { 'pages/Index.mdx': '# Hello' }
  const site = await fixture(t, files, { dir: 'pages', mode: 'static' })
  await assert.rejects(site.build(), /Index.mdx.*index.*entries/)
  const hybrid = await fixture(t, { ...spa, ...files }, { dir: 'pages' })
  await hybrid.build()
  assert.deepEqual(JSON.parse(await hybrid.read('sidepages.json')).pages, {})
})

async function entrySite(t) {
  let extra = false
  const more = 'notes/More' + ext
  const site = await fixture(t, files, {
    mode: 'static',
    entries: () => [{ source, path: '/' }, ...(extra ? [{ path: '/more/', source: more }] : [])],
  })
  const file = join(site.root, more)
  return {
    site,
    file,
    add() {
      extra = true
      return writeFile(file, files[source])
    },
    remove() {
      extra = false
      return unlink(file)
    },
  }
}

async function moreStatus(dev) {
  const r = await fetch(dev.origin + '/more/')
  const body = await r.text()
  assert.ok([200, 404].includes(r.status), 'Unexpected /more/ response ' + r.status)
  if (r.status === 200) assert.match(body, /<h1>Shared<\/h1>/)
  return r.status
}

async function waitForEntry(dev, expected) {
  for (let i = 0; i < 60; i++) {
    if ((await moreStatus(dev)) === expected) return expected
    await delay(50)
  }
  return moreStatus(dev)
}

test('dev refreshes entry discovery when watched sources appear and disappear', async (t) => {
  const { site, add, remove } = await entrySite(t)
  const dev = await site.server(true)
  try {
    // The HTTP listener can start before Vite finishes scanning nested directories.
    const notes = join(site.root, 'notes')
    const watched = () =>
      Object.entries(dev.watcher.getWatched()).some(
        ([dir, files]) => relative(notes, dir) === '' && files.includes(basename(source)),
      )
    for (let i = 0; i < 60 && !watched(); i++) await delay(50)
    assert.ok(watched(), 'Vite did not start watching the entries directory')
    assert.equal(await moreStatus(dev), 404)
    await add()
    assert.equal(await waitForEntry(dev, 200), 200)
    await remove()
    assert.equal(await waitForEntry(dev, 404), 404)
  } finally {
    await dev.close()
  }
})

test('entries created during startup are discovered without restarting Vite', async (t) => {
  const { site, file, add, remove } = await entrySite(t)
  const dev = await site.server(true)
  const events = []
  dev.watcher.on('all', (event, path) => {
    if (relative(path, file) === '') events.push(event)
  })
  try {
    assert.equal(await moreStatus(dev), 404)
    await add()
    const status = await moreStatus(dev)
    t.diagnostic('Entry at startup: events=' + JSON.stringify(events) + ', status=' + status)
    assert.equal(status, 200)
    await remove()
    assert.equal(await waitForEntry(dev, 404), 404)
  } finally {
    await dev.close()
  }
})

// Make a lost add reproducible even on platforms where the watcher starts quickly.
const noWatch = {
  name: 'no-watch',
  config(config) {
    config.server.watch = null
  },
  configureServer(server) {
    assert.equal(server.config.server.watch, null)
  },
}
for (const mode of ['static', 'hybrid']) {
  test('a missed add replaces a cached ' + mode + ' fallback under base', async (t) => {
    let rows = []
    let scans = 0
    const site = await fixture(
      t,
      mode === 'static' ? {} : spa,
      {
        mode,
        async entries() {
          scans++
          const snapshot = rows
          await delay(40)
          return snapshot
        },
      },
      '/site/',
      [noWatch],
    )
    const dev = await site.server(true)
    t.after(() => dev.close())
    const get = (path) => fetch(dev.origin + '/site/' + path, { redirect: 'manual' })
    const checkFallback = async () => {
      const res = await get('more/')
      assert.equal(res.status, mode === 'static' ? 404 : 200)
      const body = await res.text()
      if (mode === 'hybrid') assert.match(body, /<title>SPA/)
      assert.doesNotMatch(body, /<h1>Shared/)
    }
    await checkFallback()
    assert.equal(scans, 1)
    const more = 'generated/Article' + ext
    await mkdir(join(site.root, 'generated'))
    await writeFile(join(site.root, more), files[source])
    rows = [{ source: more, path: '/more/' }]
    const [short, index, ...hits] = await Promise.all(
      ['more?q=1', 'more/index.html', 'more/', 'more/?v=2'].map(get),
    )
    assert.equal(short.status, 308)
    assert.equal(short.headers.get('location'), '/site/more/?q=1')
    assert.equal(index.status, 308)
    assert.equal(index.headers.get('location'), '/site/more/')
    for (const res of hits) {
      assert.equal(res.status, 200)
      assert.match(await res.text(), /<h1>Shared<\/h1>/)
    }
    assert.match(await (await get('more/')).text(), /<h1>Shared<\/h1>/)
    assert.equal(scans, 2)
    rows = []
    await unlink(join(site.root, more))
    await checkFallback()
  })
}

test('an unwatched directory can gain a nested page after the first miss', async (t) => {
  const site = await fixture(t, spa, {}, '/', [noWatch])
  const dev = await site.server(true)
  t.after(() => dev.close())
  const read = async () => (await fetch(dev.origin + '/docs/more/')).text()
  assert.match(await read(), /<title>SPA/)
  const folder = join(site.root, 'src/static-pages/docs')
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'more' + ext), files[source])
  assert.match(await read(), /<h1>Shared<\/h1>/)
})

test('a missed add in an existing dynamic directory preserves cached unrelated routes', async (t) => {
  const folder = 'src/static-pages/[lang]/'
  const site = await fixture(
    t,
    {
      ...spa,
      [folder + 'more.data.ts']: "export const getStaticPaths = () => [{params:{lang:'en'},props:{}}]",
      ['src/static-pages/help' + ext]: files[source],
    },
    {},
    '/',
    [noWatch],
  )
  const dev = await site.server(true)
  t.after(() => dev.close())
  const read = async (path) => (await fetch(dev.origin + path)).text()
  assert.match(await read('/en/more/'), /<title>SPA/)
  await writeFile(join(site.root, folder + 'more' + ext), files[source])
  assert.match(await read('/help/'), /<h1>Shared<\/h1>/)
  assert.match(await read('/en/more/'), /<h1>Shared<\/h1>/)
  assert.match(await read('/de/more/'), /<title>SPA/)
})

test('an entries recheck cannot take down the SPA or discard a valid page on failure', async (t) => {
  let calls = 0
  const site = await fixture(
    t,
    { ...spa, ...files },
    {
      async entries() {
        if (++calls === 2) throw Error('temporarily unavailable')
        return [{ source, path: '/help/' }, ...(calls >= 3 ? [{ source, path: '/more/' }] : [])]
      },
    },
    '/',
    [noWatch],
  )
  const dev = await site.server(true)
  t.after(() => dev.close())
  const get = (path, headers = {}) => fetch(dev.origin + path, { headers })
  assert.match(await (await get('/help/')).text(), /<h1>Shared<\/h1>/)
  for (const [path, headers] of [
    ['/api/user'],
    ['/@vite/client'],
    ['/file.css'],
    ['/data', { accept: 'application/json' }],
    ['/component', { 'sec-fetch-dest': 'script' }],
  ])
    await (await get(path, headers)).text()
  assert.equal(calls, 1)
  assert.match(await (await get('/login')).text(), /<title>SPA/)
  assert.match(await (await get('/help/')).text(), /<h1>Shared<\/h1>/)
  assert.equal(calls, 2)
  assert.equal(await moreStatus(dev), 200)
  assert.equal(calls, 3)
})

test('dedicated SPA deep links do not recheck explicit static entries', async (t) => {
  let calls = 0
  const site = await fixture(
    t,
    { ...spa, ...files },
    {
      spa: { scope: '/app/' },
      entries() {
        calls++
        return [{ source, path: '/help/' }]
      },
    },
    '/base/',
    [noWatch],
  )
  const dev = await site.server(true)
  t.after(() => dev.close())
  const read = async (path) => (await fetch(dev.origin + '/base/' + path)).text()
  assert.match(await read('help/'), /<h1>Shared<\/h1>/)
  for (const path of ['app/login', 'app/', 'app/account?tab=2']) assert.match(await read(path), /<title>SPA/)
  assert.equal(calls, 1)
})

for (const hydrate of [false, true])
  for (const custom of [false, true]) {
    test('single viewport in dev and build, hydrate=' + hydrate + ' custom=' + custom, async (t) => {
      const tag = custom ? '<meta name="viewport" content="width=device-width, viewport-fit=cover" />' : ''
      const page = isVue
        ? '<template><Teleport to="head">' + tag + '</Teleport><h1>Hi</h1></template>'
        : 'export default ()=> <>' + tag + '<h1>Hi</h1></>'
      const site = await fixture(t, { ['src/static-pages/index' + ext]: page }, { mode: 'static', hydrate })
      await site.build()
      const server = await site.server(true)
      try {
        for (const html of [await site.read('index.html'), await (await fetch(server.origin)).text()]) {
          assert.equal(html.match(/name="viewport"/g)?.length, 1, html.slice(0, 400))
          assert.ok(html.includes(custom ? 'viewport-fit=cover' : 'initial-scale=1'))
        }
      } finally {
        await server.close()
      }
    })
  }

test('explicit pages ship styles without JS and preserve multi-value head links', async (t) => {
  const head =
    '<link rel="icon" href="/icon.svg" sizes="16x16"/><link rel="icon" href="/icon.svg" sizes="32x32"/><link rel="alternate" href="/en/"/><meta name="viewport" content="width=600"/><meta name="viewport" content="width=700"/>'
  const component = isVue
    ? '<template><Teleport to="head">' +
      head +
      '</Teleport><p>Page</p></template><style>p{color:blue}</style>'
    : "import './style.css';export default ()=><>" + head + '<p>Page</p></>'
  let report
  const site = await fixture(
    t,
    {
      ...files,
      [source]: component,
      'notes/style.css': 'p{color:blue}',
    },
    {
      mode: 'static',
      document: { icon: '/unused.svg' },
      entries: () => [
        { source, path: '/' },
        { source, path: '/en/' },
      ],
      onPagesResolved(rows) {
        report = rows
      },
    },
  )
  await site.build()
  assert.equal(report.length, 2)
  for (const row of report) {
    assert.equal(row.entry, null)
    assert.deepEqual(row.chunks, [])
    assert.deepEqual(row.imports, [])
    assert.equal(row.css.length, 1)
    const html = await site.read(row.output)
    assert.ok(html.includes('href="/' + row.css[0] + '"'))
    assert.equal(html.match(/rel="icon"/g)?.length, 2)
    assert.match(html, /rel="alternate"/)
    assert.match(html, /width=600/)
    assert.doesNotMatch(html, /script|modulepreload|width=700|unused.svg/)
  }
})

test('explicit mode leaves unrelated SPA .data.ts modules alone', async (t) => {
  const site = await fixture(
    t,
    {
      ...files,
      ...spa,
      'main.tsx': "import value from './my.data.ts'; document.title=value",
      'my.data.ts': "export default 'SPA'",
    },
    { entries: () => [{ source, path: '/help/' }] },
  )
  await site.build()
  assert.match(await site.read('index.html'), /<script/)
  assert.doesNotMatch(await site.read('help/index.html'), /<script/)
})

test('shared state and dynamic CSS stay local to each page and concurrent build', async (t) => {
  const make = (label) =>
    fixture(
      t,
      {
        'shared.js':
          "let calls=0; export async function read(){const {next}=await import('./late.js');return [++calls,next()].join('/')}",
        'late.js': "import './late.css'; let calls=0; export const next=()=>++calls",
        'late.css': '.late{color:teal}',
        [source]: isVue
          ? '<script setup>import {read} from "../shared.js"; const value=await read()</script><template><p>' +
            label +
            ' {{ value }}</p></template>'
          : 'import {read} from "../shared.js";export default async function Page(){return <p>{' +
            JSON.stringify(label + ' ') +
            '+await read()}</p>}',
      },
      {
        mode: 'static',
        entries: () => [
          { path: '/one/', source },
          { path: '/two/', source },
        ],
      },
    )
  await Promise.all(
    ['first', 'second'].map(async (label) => {
      const site = await make(label)
      await site.build()
      for (const path of ['one', 'two']) {
        const html = await site.read(path + '/index.html')
        assert.ok(html.includes('<p>' + label + ' 1/1</p>'), html)
        const css = html.match(/href="\/([^"]+\.css)"/)
        assert.ok(css, html)
        assert.match(await site.read(css[1]), /\.late\b/)
      }
    }),
  )
})
