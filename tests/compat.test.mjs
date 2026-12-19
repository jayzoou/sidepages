import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, home, spa, ext, isVue, framework } from './fixture.mjs'
import { staticHandler } from 'sidepages/deploy'

test('public entry points are explicit and accept only documented options', async (t) => {
  const api = await import('sidepages/' + framework)
  assert.deepEqual(Object.keys(api), ['default'])
  assert.deepEqual(Object.keys(await import('sidepages/deploy')), ['apacheRules', 'staticHandler'])
  for (const invalid of ['sidepages', 'sidepages/core/routes', 'sidepages/dist/react.js'])
    await assert.rejects(import(invalid), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' })
  for (const [options, pattern] of [
    [null, /options/],
    [[], /options/],
    [{ dir: '' }, /dir/],
    [{ dir: 42 }, /dir/],
    [{ mode: 'ssr' }, /mode/],
    [{ hydration: true }, /hydration/],
    [{ renderBatchSize: 0 }, /renderBatchSize/],
    [{ renderBatchSize: true }, /renderBatchSize/],
    [{ renderCache: true }, /renderCache/],
    [{ renderCache: '  ' }, /renderCache/],
    [{ mdxCache: 'auto' }, /mdxCache/],
    [{ spa: null }, /spa.scope/],
    [{ spa: false }, /spa.scope/],
    [{ spa: { scope: '/app/', fallback: '/fake/' } }, /spa.fallback/],
    [{ spa: { scope: '/api/' } }, /Reserved/],
    [{ spa: { scope: '/assets/' } }, /Reserved/],
    [{ staticScopes: 'help' }, /staticScopes/],
    [{ staticScopes: [false] }, /scope/],
    [{ staticScopes: ['/a%2Fb/'] }, /scope/],
    [{ mode: 'static', staticScopes: [] }, /hybrid/],
  ]) {
    const site = await fixture(t, { ...home, ...spa }, options)
    await assert.rejects(async () => site.build(), pattern)
  }
})
test('base boundaries are checked before Vite normalizes the URL', async (t) => {
  for (const base of [
    '../',
    'https://cdn.invalid/',
    '//cdn/',
    '/site//',
    '/blog/../',
    '/site?x',
    '/site#hash',
    '/invalid%2Fpath/',
  ]) {
    const site = await fixture(t, home, { mode: 'static' }, base)
    await assert.rejects(site.build(), /base/)
  }
  const site = await fixture(t, home, { mode: 'static' }, '/nested/site')
  await site.build()
  const map = JSON.parse(await site.read('sidepages.json'))
  assert.equal(map.base, '/nested/site/')
  assert.throws(() => staticHandler({ ...map, base: '/nested/site' }, () => null), /trailing slash/)
})
test('asset audit respects case-sensitive hosts and copyPublicDir', async (t) => {
  const path = 'src/static-pages/index' + ext
  const files = {
    [path]: isVue
      ? '<template><img :src="\'/icon.svg\'"/></template>'
      : 'export default ()=><img src="/icon.svg"/>',
  }
  for (const [name, options] of [
    ['Icon.svg', {}],
    ['icon.svg', { copyPublicDir: false }],
  ]) {
    const site = await fixture(t, { ...files, ['public/' + name]: '<svg/>' }, { mode: 'static' })
    await assert.rejects(site.build(options), /Missing asset .*icon.svg/)
  }
  const site = await fixture(t, { ...files, 'public/icon.svg': '<svg/>' }, { mode: 'static' })
  await site.build()
  assert.equal(await site.read('icon.svg'), '<svg/>')
})
test('non-document requests and the reserved assets directory never load the SPA', async (t) => {
  const site = await fixture(
    t,
    {
      ...spa,
      ['src/static-pages/404' + ext]: isVue
        ? '<template><p>missing page</p></template>'
        : 'export default ()=><p>missing page</p>',
    },
    {},
    '/site/',
  )
  await site.build()
  const serve = staticHandler(JSON.parse(await site.read('sidepages.json')), async (file) => {
    try {
      return new Response(await site.read(file))
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  })
  for (const dev of [true, false]) {
    const server = await site.server(dev)
    try {
      for (const path of ['assets/unknown', 'assets/missing.css', 'app/missing.js', 'dashboard']) {
        const req = new Request(server.origin + '/site/' + path, { headers: { accept: 'application/json' } })
        for (const response of [await fetch(req), await serve(req)]) {
          assert.equal(response.status, 404, path)
          const text = await response.text()
          assert.doesNotMatch(text, /<title>SPA|main.tsx/)
          if (!dev) assert.doesNotMatch(text, /<script/)
          if (path !== 'dashboard') assert.doesNotMatch(text, /<script|missing page/)
        }
      }
    } finally {
      await server.close()
    }
  }
})
