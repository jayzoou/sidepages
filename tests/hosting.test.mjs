import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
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
        ['help/v1.2', 'text/html', 404],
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
          else if (path.startsWith('help/')) assert.match(html, /Custom missing/)
          else if (status === 200) assert.match(html, /<title>SPA/)
          else assert.doesNotMatch(html, /<title>SPA/)
        }
      }
    } finally {
      await srv.close()
    }
  }
})

test('module requests bypass discovery, document queries retain SPA and static routing', async (t) => {
  let scans = 0
  const site = await fixture(
    t,
    {
      ...spa,
      ...help,
      'src/query.graphql': 'query Current { name }',
    },
    {
      resolvePage() {
        scans++
      },
    },
    '/site/',
  )
  const server = await site.server(true)
  t.after(() => server.close())
  const get = (path, headers = {}) => fetch(server.origin + '/site/' + path, { headers, redirect: 'manual' })
  for (const [query, expected, headers] of [
    ['?import&raw', /query Current/],
    ['?import&url', /query\.graphql/],
    ['?raw', /query Current/, { 'sec-fetch-dest': 'script' }],
    ['?url', /query\.graphql/, { 'sec-fetch-dest': 'script' }],
  ]) {
    const r = await get('src/query.graphql' + query, headers)
    assert.equal(r.status, 200, query)
    assert.match(r.headers.get('content-type'), /javascript/)
    assert.match(await r.text(), expected)
  }
  for (const dest of ['script', 'style', 'worker', 'sharedworker', 'serviceworker', 'image', 'font']) {
    const r = await get('unknown.custom', { 'sec-fetch-dest': dest })
    assert.equal(r.status, 404, dest)
    assert.doesNotMatch(await r.text(), /<title>SPA/)
  }
  assert.equal(scans, 0)
  for (const query of ['?url=/app', '?raw=false', '?redirect=post.mdx', '?next=/help?import']) {
    assert.match(await (await get('dashboard' + query)).text(), /<title>SPA/, query)
    assert.match(await (await get('help/' + query)).text(), /<title>Help/, query)
  }
  for (const headers of [
    { accept: 'text/html' },
    { 'sec-fetch-dest': 'document' },
    { 'sec-fetch-dest': 'iframe' },
  ]) {
    assert.match(await (await get('dashboard?raw', headers)).text(), /<title>SPA/)
    assert.match(await (await get('help/?url=x', headers)).text(), /<title>Help/)
    assert.equal((await get('help?import', headers)).headers.get('location'), '/site/help/?import')
  }
  assert.ok(scans > 0)
})

test('scoped SPA and static mode never serve the source index outside the application', async (t) => {
  for (const options of [{ spa: { scope: '/app/' } }, { mode: 'static' }]) {
    for (const custom of [false, true]) {
      const files = { ...spa, ...help }
      if (!custom) delete files['src/static-pages/404' + ext]
      const site = await fixture(t, files, options, '/site/')
      await site.build()
      for (const dev of [true, false]) {
        const server = await site.server(dev)
        try {
          for (const path of ['', 'index.html', 'index', 'dashboard']) {
            const r = await fetch(server.origin + '/site/' + path, { headers: { accept: 'text/html' } })
            const text = await r.text()
            assert.equal(r.status, 404, JSON.stringify({ options, path, dev, custom }))
            assert.doesNotMatch(text, /<title>SPA|main.tsx/)
            if (custom && !path) assert.match(text, /Custom missing/)
          }
          if (options.spa)
            assert.match(await (await fetch(server.origin + '/site/app/login')).text(), /<title>SPA/)
        } finally {
          await server.close()
        }
      }
    }
  }
})

test('an existing page under assets keeps its URL and warns about host routing', async (t) => {
  const warnings = []
  const site = await fixture(
    t,
    {
      ...spa,
      ['src/static-pages/assets/help' + ext]: isVue
        ? '<template><h1>Guide</h1></template>'
        : 'export default ()=><h1>Guide</h1>',
    },
    {},
    '/site/',
    [
      {
        name: 'warnings',
        configResolved(c) {
          if (!c.build.ssr) c.logger.warn = (m) => warnings.push(m)
        },
      },
    ],
  )
  await site.build()
  for (const dev of [true, false]) {
    const server = await site.server(dev)
    try {
      const get = (path) =>
        fetch(server.origin + '/site/assets/' + path, {
          redirect: 'manual',
          headers: { accept: 'text/html' },
        })
      assert.match(await (await get('help/')).text(), /<h1>Guide/)
      const r = await get('help?ref=old')
      assert.equal(r.status, 308)
      assert.equal(r.headers.get('location'), '/site/assets/help/?ref=old')
      assert.equal((await get('missing')).status, 404)
      assert.equal((await get('missing.js')).status, 404)
    } finally {
      await server.close()
    }
  }
  assert.ok(
    warnings.some((m) => m.includes('/assets/help/')),
    warnings.join('\n'),
  )
})

test('a broad dynamic loader cannot take down fixed pages or a dedicated SPA prefix', async (t) => {
  const files = {
    ...spa,
    ...help,
    ['src/static-pages/[slug]' + ext]: isVue ? '<template>Post</template>' : 'export default ()=><p>Post</p>',
    'src/static-pages/[slug].data.ts': "export function getStaticPaths(){throw Error('CMS offline')}",
  }
  const site = await fixture(t, files, { spa: { scope: '/app/' } })
  const server = await site.server(true)
  t.after(() => server.close())
  const get = (path) => fetch(server.origin + path, { redirect: 'manual' })
  assert.equal((await get('/app')).status, 308)
  assert.match(await (await get('/app/')).text(), /<title>SPA/)
  assert.match(await (await get('/help/')).text(), /<title>Help/)
  assert.equal((await get('/post/')).status, 500)
  await assert.rejects(site.build(), /CMS offline/)
})

for (const hmr of [true, false])
  test('a request during a slow Vite watch hook cannot cache stale dynamic paths, hmr=' + hmr, async (t) => {
    const post = 'src/static-pages/blog/[slug]'
    const started = Promise.withResolvers()
    const site = await fixture(
      t,
      {
        ...spa,
        [post + ext]: isVue ? '<template><h1>Post</h1></template>' : 'export default ()=><h1>Post</h1>',
        [post + '.data.ts']:
          "import slug from '../../slug.json'; export const getStaticPaths=()=>[{params:{slug}}]",
        'src/slug.json': '"before"',
      },
      { staticScopes: ['/blog/'] },
      '/',
      [
        {
          name: 'slow-watch',
          config: () => ({ server: { hmr } }),
          async watchChange(file) {
            if (file.endsWith('/slug.json')) {
              started.resolve()
              await delay(250)
            }
          },
        },
      ],
    )
    const server = await site.server(true)
    t.after(() => server.close())
    const get = async (slug) => {
      const r = await fetch(server.origin + '/blog/' + slug + '/')
      return [r.status, await r.text()]
    }
    assert.match((await get('before'))[1], /<h1>Post/)
    await writeFile(join(site.root, 'src/slug.json'), '"after"')
    await Promise.race([
      started.promise,
      delay(3000, null, { ref: false }).then(() => assert.fail('watchChange was not called')),
    ])
    await get('after')
    for (let i = 0; i < 50; i++) {
      if ((await get('after'))[1].includes('<h1>Post')) {
        assert.equal((await get('before'))[0], 404)
        return
      }
      await delay(50)
    }
    assert.fail('dynamic route did not refresh')
  })
