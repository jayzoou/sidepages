import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { channel } from 'node:diagnostics_channel'
import { join } from 'node:path'
import { mkdir, readFile, readdir, writeFile, rename, unlink } from 'node:fs/promises'
import { fixture, ext, isVue, framework } from './fixture.mjs'

function watch(t, name = 'sidepages:mdx') {
  const rows = []
  const events = channel(name)
  const receive = ({ target, hits, misses }) => rows.push([target, hits, misses])
  events.subscribe(receive)
  t.after(() => events.unsubscribe(receive))
  return rows
}
const options = { mode: 'static', mdx: true, renderBatchSize: 1 }
test('MDX cache is content based, isolated per target, pruned and recoverable', async (t) => {
  const rows = watch(t)
  const site = await fixture(
    t,
    { 'src/static-pages/Index.mdx': '# Home', 'src/static-pages/b.mdx': '# Second' },
    { ...options, hydrate: ['/'] },
  )
  const file = join(site.root, 'src/static-pages/b.mdx')
  const other = join(site.root, 'src/static-pages/三 页.mdx')
  const check = async (hits, misses, clientHits = 1) => {
    await site.build()
    assert.deepEqual(rows.splice(0), [
      ['ssr', hits, misses],
      ['client', clientHits, 1 - clientHits],
    ])
    assert.deepEqual(site.builds.splice(0), ['client', 'ssr'])
  }
  await check(0, 2, 0)
  const before = await site.read('index.html')
  await check(2, 0)
  assert.equal(await site.read('index.html'), before)
  await writeFile(file, '# Edited')
  await check(1, 1)
  assert.match(await site.read('b/index.html'), /Edited/)
  await rename(file, other)
  await check(1, 1)
  assert.match(await site.read('三 页/index.html'), /Edited/)
  await unlink(other)
  await check(1, 0)
  assert.deepEqual(Object.keys(JSON.parse(await site.read('sidepages.json')).pages), ['/'])
  await writeFile(other, '# Edited')
  await check(1, 1)
  await writeFile(join(site.root, 'package-lock.json'), '{"name":"lock-change"}')
  await check(0, 2, 0)
  const dir = join(site.cacheDir, 'sidepages')
  const stored = (await readdir(dir)).find((f) => f.endsWith('-ssr.cache'))
  assert.ok(stored)
  await writeFile(join(dir, stored), 'broken')
  await check(0, 2)
  await writeFile(other, '# {')
  await assert.rejects(site.build())
  await writeFile(other, '# Edited')
  site.builds.length = 0
  rows.length = 0
  await check(2, 0)
})
test('cache opt out and plugin changes preserve fresh MDX', async (t) => {
  const rows = watch(t)
  const files = { 'src/static-pages/index.mdx': '# Original' }
  const disabled = await fixture(t, files, { ...options, mdxCache: false, renderBatchSize: false })
  await disabled.build()
  assert.deepEqual(rows, [])
  let text = 'one'
  const site = await fixture(t, files, options, '/', [
    {
      name: 'before-mdx',
      enforce: 'pre',
      transform: {
        order: 'pre',
        handler(code, id) {
          if (id.endsWith('.mdx')) {
            assert.ok(code.startsWith('# Original'))
            return code.replace('Original', text)
          }
        },
      },
    },
  ])
  await site.build()
  text = 'two'
  await site.build()
  assert.deepEqual(rows, [
    ['ssr', 0, 1],
    ['ssr', 0, 1],
  ])
  assert.match(await site.read('index.html'), /<h1>two/)
})
test('worker batches release module state, keep lazy CSS, and report page errors', async (t) => {
  const source = isVue
    ? '<script setup>import {label} from "../shared.js"; const value=await label()</script><template><p>{{value}}</p></template>'
    : "import {label} from '../shared.js'; export default async function Page(){return <p>{await label()}</p>}"
  const files = {
    'src/shared.js':
      "import {threadId} from 'node:worker_threads';let n=0;export const label=async()=>[threadId,++n,(await import('./lazy.js')).title].join('-')",
    'src/lazy.js': "import './lazy.css';export const title='ok'",
    'src/lazy.css': 'p{color:red}',
  }
  for (const id of ['a', 'b', 'c']) files['src/static-pages/' + id + ext] = source
  const site = await fixture(t, files, { mode: 'static', renderBatchSize: 2 })
  await site.build()
  const ids = []
  for (const id of ['a', 'b', 'c']) {
    const html = await site.read(id + '/index.html')
    ids.push(Number(html.match(/<p>(\d+)-1-ok<\/p>/)[1]))
    assert.match(html, /stylesheet/)
  }
  assert.ok(ids[0] > 0)
  assert.equal(ids[0], ids[1])
  assert.notEqual(ids[0], ids[2])
  await writeFile(join(site.root, 'src/lazy.js'), "throw Error('worker failure')")
  await assert.rejects(site.build(), /\/a\/.*worker failure/s)
  await writeFile(join(site.root, 'src/lazy.js'), files['src/lazy.js'])
  await site.build()
  assert.match(await site.read('c/index.html'), /-1-ok/)
})
test('non-cloneable loader props retain their original behavior', async (t) => {
  const site = await fixture(
    t,
    {
      'src/static-pages/index.data.ts': "export const load=()=>({props:{message:()=> 'original'}})",
      ['src/static-pages/index' + ext]: isVue
        ? '<script setup>defineProps(["message"])</script><template><p>{{message()}}</p></template>'
        : 'export default ({message})=><p>{message()}</p>',
    },
    { mode: 'static', renderBatchSize: 1 },
  )
  await site.build()
  assert.match(await site.read('index.html'), /<p>original/)
})

test('persistent MDX cache survives a fresh Node process and reruns imported modules', async (t) => {
  const site = await fixture(
    t,
    {
      'src/static-pages/Index.mdx': "import {name} from '../label.js'\n\n# {name}",
      'src/label.js': "export const name='first'",
    },
    options,
  )
  const script = join(site.root, 'build.mjs')
  await writeFile(
    script,
    [
      "import {build} from 'vite'",
      "import {channel} from 'node:diagnostics_channel'",
      "import adapter from '@vitejs/plugin-" + framework + "'",
      "import pages from 'sidepages/" + framework + "'",
      "channel('sidepages:mdx').subscribe(({hits,misses})=>console.log('observed',hits,misses))",
      "channel('sidepages:render').subscribe(({hits,misses})=>console.log('rendered',hits,misses))",
      "await build({configFile:false,logLevel:'silent',cacheDir:" +
        JSON.stringify(site.cacheDir) +
        ',plugins:[adapter(),pages(' +
        JSON.stringify({ ...options, renderCache: 'fresh-process' }) +
        ')]})',
    ].join('\n'),
  )
  const run = () => execFileSync(process.execPath, [script], { cwd: site.root, encoding: 'utf8' })
  assert.match(run(), /observed 0 1/)
  assert.match(await site.read('index.html'), /<h1>first/)
  assert.match(run(), /rendered 1 0/)
  await writeFile(join(site.root, 'src/label.js'), "export const name='second'")
  const log = run()
  assert.match(log, /observed 1 0/)
  assert.match(log, /rendered 0 1/)
  assert.match(await site.read('index.html'), /<h1>second/)
})
test('overlapping builds, broken storage and published directories never require a usable cache', async (t) => {
  const site = await fixture(t, { 'src/static-pages/index.mdx': '# Content' }, options)
  const build = (outDir) => site.build({ outDir })
  await Promise.all([build('a'), build('b')])
  for (const folder of ['a', 'b'])
    assert.match(await readFile(join(site.root, folder, 'index.html'), 'utf8'), /Content/)
  const rows = watch(t)
  await site.build()
  assert.deepEqual(rows.splice(0), [['ssr', 1, 0]])
  const unusable = await fixture(t, { 'src/static-pages/index.mdx': '# Still works' }, options)
  await mkdir(unusable.cacheDir, { recursive: true })
  await writeFile(join(unusable.cacheDir, 'sidepages'), 'not a directory')
  await unusable.build()
  assert.match(await unusable.read('index.html'), /Still works/)
  const exposed = await fixture(t, { 'src/static-pages/index.mdx': '# Public' }, options, '/', [
    {
      name: 'public-cache',
      config: () => ({ cacheDir: 'public/cache' }),
    },
  ])
  rows.length = 0
  await exposed.build()
  await exposed.build()
  assert.deepEqual(rows, [])
  assert.ok(
    !(await readdir(join(exposed.root, 'dist'), { recursive: true })).some((file) => file.endsWith('.cache')),
  )
})

test('render cache skips workers on hits and revalidates lazy dependency graphs and styles', async (t) => {
  const observed = watch(t, 'sidepages:render')
  const started = []
  const workers = channel('sidepages:worker')
  const receive = ({ pages, startupMs }) => started.push({ pages, startupMs })
  workers.subscribe(receive)
  t.after(() => workers.unsubscribe(receive))
  const source = isVue
    ? '<script setup>import {label} from "../shared.js"; const value=await label()</script><template><p>{{value}}</p></template>'
    : "import {label} from '../shared.js';export default async function Page(){return <p>{await label()}</p>}"
  const files = {
    'src/shared.js': "let n=0;export const label=async()=>++n+'-'+(await import('./lazy.js')).title",
    'src/lazy.js': "import './lazy.css';export const title='first'",
    'src/lazy.css': 'p{color:red}',
    ['src/static-pages/a' + ext]: source,
    ['src/static-pages/b' + ext]: source,
    ['src/static-pages/c' + ext]: isVue
      ? '<template><p>independent</p></template>'
      : 'export default ()=> <p>independent</p>',
  }
  const options = { mode: 'static', renderCache: 'v1', renderBatchSize: 2 }
  const site = await fixture(t, files, options)
  async function check(hits, misses) {
    await site.build()
    assert.deepEqual(observed.splice(0), [['render', hits, misses]])
    assert.equal(started.length, Math.ceil(misses / 2))
    assert.ok(started.every(({ startupMs }) => Number.isFinite(startupMs) && startupMs >= 0))
    assert.equal(
      started.splice(0).reduce((n, w) => n + w.pages, 0),
      misses,
    )
  }
  await check(0, 3)
  const first = await site.read('a/index.html')
  assert.match(first, /<p>1-first<\/p>/)
  assert.match(first, /stylesheet/)
  assert.doesNotMatch(await site.read('c/index.html'), /stylesheet/)
  await check(3, 0)
  assert.equal(await site.read('a/index.html'), first)
  const lazy = join(site.root, 'src/lazy.js')
  await writeFile(lazy, files['src/lazy.js'].replace('first', 'second'))
  await check(1, 2)
  assert.match(await site.read('b/index.html'), /<p>1-second<\/p>/)
  await writeFile(lazy, "throw Error('broken lazy import')")
  await assert.rejects(site.build(), /broken lazy import/)
  started.length = 0
  await writeFile(lazy, files['src/lazy.js'].replace('first', 'second'))
  await check(3, 0)
  options.renderCache = 'v2'
  await check(0, 3)
  const dir = join(site.cacheDir, 'sidepages')
  const file = (await readdir(dir)).find((f) => f.endsWith('-render.cache'))
  await writeFile(join(dir, file), 'broken')
  await check(0, 3)
  await writeFile(join(site.root, 'package-lock.json'), '{}')
  await check(0, 3)
})

test('incremental output uses fresh metadata, client entries, CSS and reported page order', async (t) => {
  const observed = watch(t, 'sidepages:render')
  let report
  const options = {
    mode: 'static',
    renderCache: 'release',
    mdx: true,
    hydrate: ['/b/'],
    document: { lang: 'en' },
    onPagesResolved: (pages) => {
      report = pages
    },
  }
  const site = await fixture(
    t,
    {
      'src/static-pages/a.mdx': "import '../color.css'\n\n# First",
      'src/static-pages/b.mdx': '# Second',
      'src/color.css': 'h1{color:blue}',
    },
    options,
  )
  await site.build()
  const original = await site.read('a/index.html')
  assert.match(original, /stylesheet/)
  assert.ok(report[1].entry)
  options.document.lang = 'fr'
  await writeFile(join(site.root, 'src/color.css'), 'h1{color:orange}')
  await site.build()
  const updated = await site.read('a/index.html')
  assert.match(updated, /<html lang="fr"/)
  assert.notEqual(updated.match(/href="([^"]+\.css)"/)[1], original.match(/href="([^"]+\.css)"/)[1])
  assert.ok((await site.read('b/index.html')).includes(report[1].entry))
  assert.deepEqual(observed.splice(0), [
    ['render', 0, 2],
    ['render', 2, 0],
  ])
  await writeFile(join(site.root, 'src/static-pages/a.mdx'), '# Edited')
  await site.build()
  assert.deepEqual(
    report.map((p) => p.path),
    ['/a/', '/b/'],
  )
  assert.match(await site.read('a/index.html'), /<h1>Edited/)
  assert.doesNotMatch(await site.read('a/index.html'), /stylesheet/)
  options.hydrate = []
  await site.build()
  assert.doesNotMatch(await site.read('b/index.html'), /<script/)
  assert.deepEqual(observed.splice(0), [
    ['render', 1, 1],
    ['render', 1, 1],
  ])
  await unlink(join(site.root, 'src/static-pages/b.mdx'))
  await site.build()
  assert.deepEqual(
    report.map((p) => p.path),
    ['/a/'],
  )
  assert.deepEqual(Object.keys(JSON.parse(await site.read('sidepages.json')).pages), ['/a/'])
})

test('loaders still run, metadata stays fresh and only changed props trigger SSR', async (t) => {
  const observed = watch(t, 'sidepages:render')
  const path = 'src/static-pages/[id]'
  const data =
    "export function getStaticPaths(){return ['a','b'].map(id=>({params:{id},props:{value:id==='a'?'first':'same'},head:{title:'old'}}))}"
  const site = await fixture(
    t,
    {
      [path + '.data.ts']: data,
      [path + ext]: isVue
        ? '<script setup>defineProps(["value"])</script><template><p>{{value}}</p></template>'
        : 'export default ({value})=><p>{value}</p>',
    },
    { mode: 'static', renderCache: 'data-v1' },
  )
  await site.build()
  await writeFile(join(site.root, path + '.data.ts'), data.replace('first', 'changed').replace('old', 'new'))
  await site.build()
  assert.deepEqual(observed, [
    ['render', 0, 2],
    ['render', 1, 1],
  ])
  assert.match(await site.read('a/index.html'), /<p>changed<\/p>/)
  assert.match(await site.read('b/index.html'), /<title>new<\/title>/)
})

test('render caching requires opt-in, deterministic props and a private cache directory', async (t) => {
  const rows = watch(t, 'sidepages:render')
  const config = { mode: 'static' }
  const files = {
    'src/static-pages/index.data.ts': "export const load=()=>({props:{message:()=> 'first'}})",
    ['src/static-pages/index' + ext]: isVue
      ? '<script setup>defineProps(["message"])</script><template><p>{{message()}}</p></template>'
      : 'export default ({message})=><p>{message()}</p>',
  }
  const site = await fixture(t, files, config)
  await site.build()
  assert.deepEqual(rows, [])
  config.renderCache = 'v1'
  await site.build()
  await writeFile(
    join(site.root, 'src/static-pages/index.data.ts'),
    files['src/static-pages/index.data.ts'].replace('first', 'second'),
  )
  await site.build()
  assert.match(await site.read('index.html'), /<p>second<\/p>/)
  assert.deepEqual(rows.splice(0), [
    ['render', 0, 0],
    ['render', 0, 0],
  ])
  const exposed = await fixture(
    t,
    { 'src/static-pages/index.mdx': '# Content' },
    { ...config, mdx: true },
    '/',
    [{ name: 'published-cache', config: () => ({ cacheDir: 'public/cache' }) }],
  )
  await exposed.build()
  await exposed.build()
  assert.deepEqual(rows, [])
  assert.ok(
    !(await readdir(join(exposed.root, 'dist'), { recursive: true })).some((f) => f.endsWith('.cache')),
  )
})

test('cached pages follow only evaluated lazy chunks and keep their own styles', async (t) => {
  const events = watch(t, 'sidepages:render')
  const page = (active) =>
    isVue
      ? '<script setup>import {text} from "../shared.js";const value=await text(' +
        active +
        ')</script><template><p>{{value}}</p></template>'
      : "import {text} from '../shared.js';export default async function Page(){return <p>{await text(" +
        active +
        ')}</p>}'
  const source = "export const text=async active=>'value-'+(active?(await import('./lazy.js')).name:'stable')"
  const lazy = "import './lazy.css'; export const name='first'"
  const site = await fixture(
    t,
    {
      'src/shared.js': source,
      'src/lazy.js': lazy,
      'src/lazy.css': 'p{color:green}',
      ['src/static-pages/b' + ext]: page(true),
      ['src/static-pages/c' + ext]: page(false),
    },
    { mode: 'static', renderCache: 'branches', renderBatchSize: 1 },
  )
  const build = async (hits, misses) => {
    await site.build()
    assert.deepEqual(events.splice(0), [['render', hits, misses]])
    assert.match(await site.read('b/index.html'), /stylesheet/)
    assert.doesNotMatch(await site.read('c/index.html'), /stylesheet/)
  }
  await build(0, 2)
  const stable = await site.read('c/index.html')
  await writeFile(join(site.root, 'src/lazy.js'), lazy.replace('first', 'second'))
  await build(1, 1)
  assert.equal(await site.read('c/index.html'), stable)
  assert.match(await site.read('b/index.html'), /value-second/)
  await writeFile(join(site.root, 'src/shared.js'), source.replace('value-', 'updated-'))
  await build(0, 2)
  assert.match(await site.read('b/index.html'), /updated-second/)
  assert.match(await site.read('c/index.html'), /updated-stable/)
  await build(2, 0)
})

test('adding and removing an unrelated earlier entry keeps stable SSR identities', async (t) => {
  const events = watch(t, 'sidepages:render')
  const files = { 'src/static-pages/b.mdx': '# Second', 'src/static-pages/c.mdx': '# Third' }
  const site = await fixture(t, files, { ...options, renderCache: 'stable' })
  await site.build()
  const a = join(site.root, 'src/static-pages/a.mdx')
  await writeFile(a, '# First')
  await site.build()
  assert.match(await site.read('a/index.html'), /<h1>First/)
  await unlink(a)
  await site.build()
  assert.deepEqual(events, [
    ['render', 0, 2],
    ['render', 2, 1],
    ['render', 2, 0],
  ])
  assert.match(await site.read('b/index.html'), /<h1>Second/)
  assert.deepEqual(Object.keys(JSON.parse(await site.read('sidepages.json')).pages), ['/b/', '/c/'])
})
