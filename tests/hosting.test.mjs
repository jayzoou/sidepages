import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { apacheRules, staticHandler } from 'sidepages/deploy'
import { fixture, home, help, spa, isVue, ext } from './fixture.mjs'

test('deployed file lookup, method guards and proxy boundaries', async (t) => {
  const site = await fixture(
    t,
    { ...spa, ...home, ...help, 'public/health': 'live' },
    { staticScopes: ['/help/'] },
    '/site/',
  )
  await site.build()
  const manifest = JSON.parse(await site.read('sidepages.json'))
  const serve = staticHandler(manifest, async (file) => {
    try {
      return new Response(await site.read(file))
    } catch (e) {
      if (e.code === 'ENOENT') return null
      throw e
    }
  })
  const request = (path, method = 'GET') => serve(new Request('https://example.test' + path, { method }))
  assert.equal(await request('/site/api/check'), null)
  assert.equal(await request('/help/'), null)
  assert.equal(await request('/site/login', 'POST'), null)
  assert.equal((await request('/site/invalid%2Fpath')).status, 400)
  assert.equal(await (await request('/site/health')).text(), 'live')
  assert.match(await (await request('/site/')).text(), /<h1>Home/)
  assert.equal(await (await request('/site/login')).text(), await site.read('__spa.html'))
  assert.equal(await (await request('/site/help/', 'HEAD')).text(), '')
  assert.equal((await request('/site/help?x=1')).headers.get('location'), '/site/help/?x=1')
  assert.equal(await (await request('/site/help/missing/')).text(), await site.read('404.html'))
  assert.equal(await (await request('/site/assets/unknown.js')).text(), '')
  assert.throws(() => apacheRules({ ...manifest, base: '/bad\\path/' }), /Apache/)
  assert.throws(() => staticHandler({ ...manifest, version: 99 }, () => null), /manifest/)
  await assert.rejects(
    staticHandler(manifest, () => null)(new Request('https://example.test/site/help/')),
    /Missing SidePages output/,
  )
})

test('Vite dev and preview pass API requests to the existing upstream', async (t) => {
  const api = createServer((req, res) =>
    res
      .writeHead(200, { 'Content-Type': 'application/json', 'X-Test-Proxy': 'received' })
      .end(JSON.stringify(req.url)),
  )
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())
  const site = await fixture(t, { ...spa, ...help })
  await site.build()
  for (const dev of [true, false]) {
    const server = await site.server(dev, { '/api': 'http://127.0.0.1:' + api.address().port })
    try {
      for (const method of ['GET', 'HEAD', 'POST']) {
        const res = await fetch(server.origin + '/api/check?v=1', { method })
        assert.equal(res.headers.get('x-test-proxy'), 'received')
        assert.equal(await res.text(), method === 'HEAD' ? '' : JSON.stringify('/api/check?v=1'))
      }
    } finally {
      await server.close()
    }
  }
})

test('broken local asset references fail the build', async (t) => {
  const site = await fixture(
    t,
    {
      ['src/static-pages/index' + ext]: isVue
        ? `<template><img :src="'/site/missing.svg'"/></template>`
        : `export default ()=><img src="/site/missing.svg"/>`,
    },
    { mode: 'static' },
    '/site/',
  )
  await assert.rejects(site.build(), /Missing asset .*missing.svg.*index\./)
})

test('dev scopes a failed loader to its template and retries after a failure', async (t) => {
  const api = createServer((_req, res) => res.end('proxy ok'))
  api.listen(0, '127.0.0.1')
  await once(api, 'listening')
  t.after(() => api.close())
  const post = 'src/static-pages/blog/[slug]'
  const site = await fixture(
    t,
    {
      ...spa,
      ...help,
      [post + ext]: isVue ? '<template><h1>Post</h1></template>' : 'export default ()=><h1>Post</h1>',
      [post + '.data.ts']: `let calls=0
    export async function getStaticPaths(){
      if(++calls===1)throw Error('CMS unavailable')
      if(calls>2)throw Error('uncached')
      return [{params:{slug:'one'}, head:{title:'Recovered'}}]
    }`,
      'src/static-pages/help.data.ts': "export const load=()=>({head:{title:'Independent'}})",
    },
    { staticScopes: ['/blog/'], hydrate: ['/help/'] },
  )
  const srv = await site.server(true, { '/api': 'http://127.0.0.1:' + api.address().port })
  t.after(() => srv.close())
  const get = (path) => fetch(srv.origin + path, { headers: { accept: 'text/html' } })
  for (const when of ['before', 'after']) {
    assert.equal(await (await get('/api/me')).text(), 'proxy ok', when)
    assert.match(await (await get('/dashboard')).text(), /<title>SPA/)
    assert.match(await (await get('/help/')).text(), /<title>Independent/)
    assert.equal((await get('/@vite/client')).status, 200)
    if (when === 'before') assert.equal((await get('/blog/one/')).status, 500)
  }
  const requests = await Promise.all([get('/blog/one/'), get('/blog/one/'), get('/blog/missing/')])
  for (const res of requests.slice(0, 2)) assert.match(await res.text(), /<title>Recovered/)
  assert.equal(requests[2].status, 404)
  await assert.rejects(site.build(), /CMS unavailable/)
})

test('HTML negotiation and dotted deep links work across dev, preview and Fetch', async (t) => {
  const site = await fixture(
    t,
    { ...spa, ...help, 'public/real.doe': 'exact file' },
    { staticScopes: ['/help/'] },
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
    const srv = await site.server(dev)
    try {
      for (const [path, accept, status] of [
        ['users/jane.doe', 'text/html', 200],
        ['releases/v1.2', '*/*', 200],
        ['real.doe', 'text/html', 200],
        ['help/none.x', 'text/html', 404],
        ['app/data.JSON', 'text/html', 404],
        ['file.css', 'text/html', 404],
        ['dashboard', 'application/json,text/html;q=0, */*;q=1', 404],
        ['dashboard', '*/*;q=0, text/*;q=0.6', 200],
        ['dashboard', 'text/*;q=0.00, */*', 404],
        ['dashboard', 'text/html;q=0.01', 200],
        ['dashboard', 'text/htmlx', 404],
        ['dashboard', 'application/json', 404],
      ]) {
        const req = new Request(srv.origin + '/site/' + path, { headers: { accept } })
        for (const response of [await fetch(req), await serve(req)]) {
          assert.equal(response.status, status, path + ' ' + accept)
          const html = await response.text()
          if (path === 'real.doe') assert.equal(html, 'exact file')
          else if (status === 200) assert.match(html, /<title>SPA/)
          else assert.doesNotMatch(html, /<title>SPA/)
        }
      }
    } finally {
      await srv.close()
    }
  }
})
