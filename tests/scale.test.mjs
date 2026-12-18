import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture } from './fixture.mjs'
import { dynamicFiles, individualFiles } from './scale-cases.mjs'

test('G06: 1,000 concrete pages from one template, no missing pages or cross-page state', async (t) => {
  const count = 1000
  const site = await fixture(t, dynamicFiles(count), { mode: 'static' })
  const start = performance.now()
  await site.build()
  const ms = performance.now() - start
  const paths = JSON.parse(await site.read('sidepages.json')).pages
  const files = await readdir(join(site.root, 'dist'), { recursive: true })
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
  const output = await readdir(join(site.root, 'dist'), { recursive: true })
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
