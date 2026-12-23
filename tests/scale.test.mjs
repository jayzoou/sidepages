import { test } from 'node:test'
import assert from 'node:assert/strict'
import { channel } from 'node:diagnostics_channel'
import { build } from 'vite'
import { readFile, writeFile, unlink, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, isVue } from './fixture.mjs'
import { dynamicFiles, individualFiles } from './scale-cases.mjs'

async function outputFiles(root) {
  return (await readdir(join(root, 'dist'), { recursive: true })).map((file) => file.replaceAll('\\', '/'))
}

test('G06: 1,000 concrete pages from one template, no missing pages or cross-page state', async (t) => {
  const count = 1000
  const site = await fixture(t, dynamicFiles(count), { mode: 'static' })
  const start = performance.now()
  await site.build()
  const ms = performance.now() - start
  const paths = JSON.parse(await site.read('sidepages.json')).pages
  const files = await outputFiles(site.root)
  assert.deepEqual(site.builds, ['client', 'ssr'])
  assert.equal(Object.keys(paths).length, count)
  assert.equal(files.filter((f) => f.endsWith('.html')).length, count)
  assert.equal(files.filter((f) => /\.[cm]?js$/.test(f)).length, 0)
  const css = files.filter((f) => f.endsWith('.css'))
  assert.equal(css.length, 1)
  for (let i = 0; i < count; i++) {
    const file = 'blog/' + i + '/index.html'
    assert.equal(paths['/blog/' + i + '/'], file)
    const html = await site.read(file)
    assert.ok(html.includes('<title>Article ' + i + '</title>'), file)
    assert.ok(html.includes('<article>post-' + i + '-' + 'x'.repeat(4096) + '</article>'), file)
    assert.ok(html.includes('href="/' + css[0] + '"'), file)
    assert.doesNotMatch(html, /NEVER_SERIALIZE|<script|modulepreload/)
  }
  t.diagnostic(JSON.stringify({ pages: count, ms: Math.round(ms), builds: site.builds, js: 0 }))
})

test('G06: 1,000 individual components, same compilation count', async (t) => {
  const pages = 1000
  const files = individualFiles(pages)
  const site = await fixture(t, files, { mode: 'static' })
  const start = performance.now()
  await site.build()
  const ms = performance.now() - start
  const paths = JSON.parse(await site.read('sidepages.json')).pages
  const output = await outputFiles(site.root)
  assert.deepEqual(site.builds, ['client', 'ssr'])
  assert.equal(Object.keys(paths).length, pages)
  assert.equal(output.filter((f) => f.endsWith('.html')).length, pages)
  assert.equal(output.filter((f) => /\.[cm]?js$/.test(f)).length, 0)
  const css = output.filter((f) => f.endsWith('.css'))
  assert.equal(css.length, 1)
  for (let i = 0; i < pages; i++) {
    const path = 'item-' + i + '/index.html'
    assert.equal(paths['/item-' + i + '/'], path)
    // Vue surrounds slot content with SSR fragment markers.
    const html = (await site.read(path)).replaceAll('<!--[-->', '').replaceAll('<!--]-->', '')
    assert.ok(html.includes('<title>Page ' + i + '</title>'), path)
    assert.ok(html.includes('<article>item-' + i + '-' + 'y'.repeat(4096) + '</article>'), path)
    assert.ok(html.includes('href="/' + css[0] + '"'), path)
  }
  t.diagnostic(JSON.stringify({ pages, ms: Math.round(ms), builds: site.builds, js: 0 }))
})

if (isVue)
  test('large file-config builds isolate the Vue compiler, forward failures and clean up', async (t) => {
    const events = channel('sidepages:compiler')
    const isolated = []
    const receive = (message) => isolated.push(message.isolated)
    events.subscribe(receive)
    t.after(() => events.unsubscribe(receive))
    const site = await fixture(t, {
      'src/card.vue': '<template><h1>Card</h1></template><style>h1{color:red}</style>',
      'vite.config.mjs': [
        "import {existsSync,writeFileSync} from 'node:fs'",
        "import vue from '@vitejs/plugin-vue'",
        "import pages from 'sidepages/vue'",
        "export default {plugins:[vue(),pages({mode:'static',renderCache:'v1',entries:()=>Array.from({length:2500},(_,i)=>({path:'/p'+i+'/',source:'src/card.vue',head:{title:'Card '+i}}))}),",
        "{name:'pid',config(c,env){if(env.isSsrBuild){writeFileSync(c.root+'/pid',String(process.pid));if(existsSync(c.root+'/fail'))throw Error('expected compiler failure')}}}]}",
      ].join('\n'),
    })
    const run = () => build({ root: site.root, logLevel: 'silent', cacheDir: site.cacheDir })
    const flag = join(site.root, 'fail')
    await writeFile(flag, 'fail')
    await assert.rejects(run(), /expected compiler failure/)
    assert.ok(!(await readdir(site.root)).some((name) => name.startsWith('.sidepages-')))
    await unlink(flag)
    await run()
    assert.notEqual(await readFile(join(site.root, 'pid'), 'utf8'), String(process.pid))
    const doc = await site.read('p2499/index.html')
    assert.match(doc, /<title>Card 2499<\/title>/)
    assert.match(doc, /stylesheet/)
    assert.match(doc, /<h1>Card<\/h1>/)
    assert.deepEqual(isolated, [true, true])
  })

if (isVue)
  test('cached Vue directory rebuilds join the compiler on client failure and recover', async (t) => {
    const site = await fixture(t, {
      ...individualFiles(2500),
      'vite.config.mjs': [
        "import {existsSync} from 'node:fs'",
        "import vue from '@vitejs/plugin-vue'",
        "import pages from 'sidepages/vue'",
        "export default {plugins:[vue(),pages({mode:'static',renderCache:'v1'}),",
        "{name:'client-failure',apply:(_,env)=>!env.isSsrBuild,renderStart(){if(existsSync(import.meta.dirname+'/fail')) throw Error('client stopped')}}]}",
      ].join('\n'),
    })
    const starts = []
    const compiler = channel('sidepages:compiler')
    const schedule = ({ overlap }) => starts.push(overlap)
    compiler.subscribe(schedule)
    t.after(() => compiler.unsubscribe(schedule))
    const stats = []
    const receive = ({ hits }) => stats.push(hits)
    const events = channel('sidepages:render')
    events.subscribe(receive)
    t.after(() => events.unsubscribe(receive))
    const run = () => build({ root: site.root, logLevel: 'silent', cacheDir: site.cacheDir })
    await run()
    await run()
    const file = join(site.root, 'src/static-pages/item-0.vue')
    const original = await readFile(file, 'utf8')
    await writeFile(file, original.replace('Page 0', 'Changed'))
    const flag = join(site.root, 'fail')
    await writeFile(flag, 'fail')
    await assert.rejects(run(), /client stopped/)
    assert.ok(!(await readdir(site.root)).some((name) => name.startsWith('.sidepages-')))
    assert.deepEqual(starts, [false, true, true])
    assert.deepEqual(stats, [0, 2500])
    await unlink(flag)
    await run()
    assert.match(await site.read('item-0/index.html'), /<title>Changed<\/title>/)
    assert.deepEqual(stats, [0, 2500, 2499])
    await writeFile(file, '<template><unclosed>')
    await assert.rejects(run(), /item-0.vue|missing end tag/i)
    assert.ok(!(await readdir(site.root)).some((name) => name.startsWith('.sidepages-')))
    await writeFile(file, original)
    await run()
    assert.match(await site.read('item-0/index.html'), /<title>Page 0<\/title>/)
    assert.deepEqual(stats, [0, 2500, 2499, 2499])
    assert.equal(starts[4], true)
  })
