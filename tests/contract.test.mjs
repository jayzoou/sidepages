import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { fixture, spa, isVue, ext } from './fixture.mjs'

import { matrix } from './matrix.mjs'
for (const [name, files, options, base, rows] of matrix)
  test(name + ' dev and preview', async (t) => {
    const site = await fixture(t, files, options, base)
    for (const dev of [true, false]) {
      if (!dev) {
        await site.build()
        assert.deepEqual(site.builds, ['client', 'ssr'])
        const manifest = JSON.parse(await site.read('sidepages.json'))
        if (name === 'B') assert.equal(manifest.spa.fallback, '__spa.html')
        if (name === 'C') assert.equal(manifest.spa.fallback, 'app/index.html')
        if (name === 'D') assert.equal(manifest.spa, null)
      }
      const server = await site.server(dev)
      try {
        for (const [id, path, status, expected] of rows) {
          const label = id + ' ' + (dev ? 'dev' : 'preview') + ' ' + path
          for (const method of ['GET', 'HEAD']) {
            const response = await fetch(server.origin + path, {
              method,
              redirect: 'manual',
              headers: { accept: 'text/html' },
            })
            const body = await response.text()
            assert.equal(response.status, status, label + ' ' + body.slice(0, 300))
            if (status === 308) assert.equal(response.headers.get('location'), expected, label)
            if (method === 'HEAD') {
              assert.equal(body, '', label)
              continue
            }
            if (status === 308) continue
            assert.ok(body.includes(expected), label + ' ' + body.slice(0, 400))
            if (status === 404) assert.doesNotMatch(body, /<title>SPA/)
            if (!dev && expected !== '<title>SPA') assert.doesNotMatch(body, /<script|modulepreload/)
            if (expected === '<title>Help') {
              const assets = [...body.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1])
              assert.ok(
                assets.some((s) => s.includes('.css')),
                label + body,
              )
              assert.ok(
                assets.some((s) => s.includes('.svg')),
                label + body,
              )
              for (const url of assets) {
                assert.ok(url.startsWith(base) && !url.startsWith('/site/site/'), label + url)
                const asset = await fetch(server.origin + url, {
                  headers: { accept: url.endsWith('.css') ? 'text/css' : '*/*' },
                })
                assert.equal(asset.status, 200, label + url)
                await asset.arrayBuffer()
              }
            }
          }
        }
      } finally {
        await server.close()
      }
    }
  })

const pages = 'src/static-pages/'
const post = pages + 'blog/[slug]'
const template = isVue
  ? `<script setup>defineProps(['text'])</script>
<template><main><Teleport to="head"><title>Default</title><meta name="description" content="Default"/><link rel="canonical" href="/default"/></Teleport><h1>{{text}}</h1></main></template>`
  : 'export default function Page({text}) { return <main><title>Default</title><meta name="description" content="Default"/><link rel="canonical" href="/default"/><h1>{text}</h1></main> }'

test('data runs once, merged head is escaped and scoped, unused data stays off disk', async (t) => {
  const id = 'PRIVATE_SENTINEL_234'
  const files = {
    ...spa,
    [pages + 'index' + ext]: template,
    [pages + 'index.data.ts']:
      `export const load=async()=>({props:{text:"Article list"},head:{title:"All posts"}})`,
    [post + ext]: template,
    [post + '.data.ts']: `
      import {appendFile} from 'node:fs/promises'
      import privateUrl from '../../sensitive.txt?url'
      import {secret} from '../../private'
      export async function getStaticPaths(){
        await appendFile(LOG, '1')
        if(!privateUrl || !secret) throw Error('missing test data')
        return ['first','中文 标题'].map((slug,i)=>({
          params:{slug},props:{text:'Post '+i, unused:secret},
          head:{title:'Title '+i+' </title><script>bad()</script>',description:'" & <'+i,canonical:'https://example.org/blog/'+i+'/'}
        }))
      }`,
    'src/private.ts': 'export const secret="' + id + '"',
    'src/sensitive.txt': id,
  }
  const site = await fixture(t, files, { staticScopes: ['/blog/'] }, '/site/')
  const log = join(site.root, 'log')
  await writeFile(
    join(site.root, post + '.data.ts'),
    files[post + '.data.ts'].replace('LOG', JSON.stringify(log)),
  )
  await site.build({ sourcemap: true })
  assert.equal(await readFile(log, 'utf8'), '1')
  assert.deepEqual(site.builds, ['client', 'ssr'])
  const index = await site.read('index.html')
  assert.match(index, /<title>All posts<\/title>/)
  assert.match(index, /content="Default"/)
  assert.match(index, /href="\/default"/)
  assert.match(index, /Article list/)
  const siteMap = JSON.parse(await site.read('sidepages.json'))
  assert.equal(siteMap.spa.fallback, '__spa.html')
  for (const [i, slug] of ['first', '中文 标题'].entries()) {
    const path = '/blog/' + encodeURIComponent(slug) + '/'
    const html = await site.read(siteMap.pages[path])
    assert.ok(html.includes('<h1>Post ' + i + '</h1>'))
    assert.ok(html.includes('Title ' + i + ' &lt;/title&gt;&lt;script&gt;bad()&lt;/script&gt;'))
    assert.ok(html.includes('https://example.org/blog/' + i + '/'))
    assert.match(html, /content="&quot; &amp;/)
    assert.doesNotMatch(html, /Default|<script|modulepreload/)
    for (const re of [/<title>/g, /name="description"/g, /rel="canonical"/g])
      assert.equal(html.match(re)?.length, 1)
  }
  const all = await readdir(join(site.root, 'dist'), { recursive: true, withFileTypes: true })
  assert.ok(all.some((f) => f.name.endsWith('.map')))
  for (const f of all.filter((f) => f.isFile())) {
    const source = await readFile(join(f.parentPath, f.name), 'utf8')
    assert.ok(!source.includes(id), f.name)
    assert.doesNotMatch(source, /getStaticPaths|\.data\.ts|sensitive\.txt|node:fs|\/private\.ts/)
    if (!f.name.endsWith('.html')) assert.doesNotMatch(source, /Article list|Post 0/)
  }
  for (const dev of [true, false]) {
    const srv = await site.server(dev)
    try {
      const res = await fetch(srv.origin + '/site/blog/' + encodeURIComponent('中文 标题') + '/')
      assert.equal(res.status, 200)
      assert.match(await res.text(), /Post 1/)
      assert.equal((await fetch(srv.origin + '/site/blog/missing/')).status, 404)
    } finally {
      await srv.close()
    }
  }
  assert.equal(await readFile(log, 'utf8'), '11')
})

test('client entry cannot import companion data code', async (t) => {
  const site = await fixture(t, {
    ...spa,
    'main.tsx': "import {load} from './src/static-pages/index.data'; console.log(load())",
    [pages + 'index.data.ts']: 'export const load=()=>({props:{}})',
    [pages + 'index' + ext]: template,
  })
  await assert.rejects(site.build(), /Build-only data module/)
})
