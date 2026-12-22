import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { join } from 'node:path'
import { symlink, writeFile } from 'node:fs/promises'
import { fixture, spa, home, help, ext, isVue } from './fixture.mjs'
import { checkRoutes } from '../scripts/check/index.mjs'

const dist = (site) => join(site.root, 'dist')
const route = (url, expect, text) => ({ url, expect, text })
async function serve(t, handler) {
  const server = createServer(handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  return 'http://127.0.0.1:' + server.address().port
}

test('protected SPA URLs include Hash bookmarks, public files, scopes and nested dynamic pages', async (t) => {
  let sources
  const site = await fixture(
    t,
    {
      ...spa,
      ...home,
      ...help,
      'public/callback': 'text',
      ['src/static-pages/team/[user]' + ext]: isVue
        ? '<template><h1>Account</h1></template>'
        : 'export default ()=><h1>Account</h1>',
      'src/static-pages/team/[user].data.ts':
        "export const getStaticPaths=()=>[{params:{user:'陈'},props:{}}]",
    },
    {
      staticScopes: ['/help/'],
      onPagesResolved: (pages) => {
        sources = pages
      },
    },
    '/site/',
  )
  await site.build()
  const before = await site.read('sidepages.json')
  const paths = [
    '/help?token=SECRET#section',
    '/#/settings',
    '/help/desk',
    '/callback',
    '/team/陈',
    '/app.js',
    '/@jay',
    '/x%2Fy',
    '/tags/100%25',
    '/help/index.html',
    '/login',
    '/users/jay.z',
    '/helpdesk',
  ]
  const report = await checkRoutes({
    dist: dist(site),
    sources,
    config: { routes: paths.map((url) => route(url, 'spa')) },
  })
  assert.equal(report.ok, false)
  assert.deepEqual(
    report.results.map((r) => r.prediction.kind),
    [
      'static',
      'static',
      '404',
      'asset',
      'static',
      '404',
      'pass',
      'invalid',
      'invalid',
      'static',
      'spa',
      'spa',
      'spa',
    ],
  )
  assert.equal(report.results[0].redirect, '/site/help/?…')
  assert.equal(report.results[0].prediction.source, 'src/static-pages/help' + ext)
  assert.equal(report.results[4].prediction.source, 'src/static-pages/team/[user]' + ext)
  assert.equal(report.results[4].prediction.file, 'team/陈/index.html')
  assert.equal(report.results[9].redirect, '/site/help/')
  assert.equal(report.results[10].prediction.file, '__spa.html')
  assert.equal(report.results[2].prediction.rule, 'staticScopes /help/')
  assert.equal(report.results[3].prediction.rule, 'file')
  assert.equal(report.results.filter((r) => r.issues.length).length, 10)
  assert.ok(report.results.every((r) => !r.responses.length))
  assert.ok(!JSON.stringify(report).includes('SECRET'))
  assert.equal(await site.read('sidepages.json'), before)
  assert.doesNotMatch(before, /SECRET|\.tsx|\.vue|settings/)
})

test('diff reports deleted page going to SPA, only warnings for undeclared changes', async (t) => {
  const site = await fixture(t, { ...spa, ...help, ...home })
  await site.build()
  const current = JSON.parse(await site.read('sidepages.json'))
  const previous = {
    ...current,
    pages: { '/old/': 'old/index.html' },
    spa: { scope: '/', fallback: 'index.html' },
  }
  const config = { routes: [route('/old/', 'spa')], staticPrefixes: ['/help/'] }
  const report = await checkRoutes({ dist: dist(site), config, previous })
  assert.ok(report.ok)
  assert.deepEqual(
    report.warnings.map((w) => [w.code, w.path ?? w.key]),
    [
      ['removed', '/old/'],
      ['changed', 'spa'],
      ['added', '/'],
    ],
  )
  assert.equal(report.warnings[0].now, 'spa')
  config.routes[0].expect = '404'
  assert.equal((await checkRoutes({ dist: dist(site), config, previous })).ok, false)
})

test('preview checks GET, HEAD, redirect destination, MIME, entry scripts, text, assets and 404', async (t) => {
  const site = await fixture(
    t,
    { ...spa, ...home, ...help, 'public/health.txt': 'ok' },
    { staticScopes: ['/help/'], hydrate: ['/help/'] },
    '/site/',
  )
  await site.build()
  const server = await site.server(false)
  t.after(() => server.close())
  const routes = [
    route('/', 'static', 'Home'),
    route('/login?return=%2Fa', 'spa'),
    route('/help?x=1#faq', 'static', 'Help'),
    route('/help/missing/', '404', 'Custom missing'),
    route('/assets/missing.js', '404'),
    { url: '/health.txt', expect: 'asset', mime: 'text/plain' },
  ]
  const report = await checkRoutes({ dist: dist(site), config: { routes }, origin: server.origin })
  assert.ok(report.ok, JSON.stringify(report))
  assert.deepEqual(
    report.results[2].responses.map((r) => r.status),
    [308, 308, 200, 200],
  )
  assert.deepEqual(
    report.results[1].responses.map((r) => r.method),
    ['GET', 'HEAD'],
  )
  assert.equal(report.results[2].responses[2].scripts.length, 1)
  assert.equal(report.results[2].entries[0].responses[0].status, 200)
  assert.equal(report.results[1].responses[0].matchesBuild, true)
  assert.equal(report.results[4].prediction.file, undefined)
})

test('HTTP 200 catches static home as login, SPA as article, stale HTML, stale script and soft 404', async (t) => {
  const site = await fixture(
    t,
    { ...spa, ...home, ...help, 'public/status.txt': 'live' },
    { staticScopes: ['/help/'] },
  )
  await site.build()
  const shell = await site.read('__spa.html'),
    article = await site.read('help/index.html'),
    landing = await site.read('index.html')
  const endpoints = {
    '/login': landing,
    '/help/': shell,
    '/help/?old': article.replace('<h1>Help</h1>', '<h1>Old page</h1><!-- Help -->'),
    '/dash': shell.replace(/src="[^"]+\.js"/, 'src="/wrong.js?token=SECRET"'),
    '/help/gone/': shell,
    '/assets/lost.js': shell,
    '/mime': shell,
    '/status.txt': 'old',
    '/help/?ok': article.replace('<head>', '<head>\n<!-- host comment -->'),
    '/entry': shell,
  }
  const requests = []
  const origin = await serve(t, (req, res) => {
    requests.push(req.url)
    res.setHeader(
      'content-type',
      req.url === '/mime' || req.url === '/status.txt' ? 'text/plain' : 'text/html',
    )
    res.end(endpoints[req.url] ?? shell)
  })
  const routes = [
    route('/login', 'spa'),
    route('/help/', 'static'),
    route('/help/?old', 'static', 'Help'),
    route('/dash', 'spa'),
    route('/help/gone/', '404'),
    route('/assets/lost.js', '404'),
    route('/mime', 'spa'),
    { url: '/status.txt', expect: 'asset', mime: 'text/plain' },
    route('/help/?ok', 'static'),
    route('/entry', 'spa'),
  ]
  const report = await checkRoutes({ dist: dist(site), origin, config: { routes } })
  assert.equal(report.ok, false)
  assert.ok(report.results.every((r) => r.responses[0].status === 200))
  assert.deepEqual(
    report.results.map((r) => r.issues.length > 0),
    [true, true, true, true, true, true, true, true, false, true],
  )
  assert.equal(report.results[0].responses[0].servedFile, 'index.html')
  assert.equal(report.results[1].responses[0].servedFile, '__spa.html')
  assert.equal(report.results[9].responses[0].matchesBuild, true)
  assert.equal(report.results[9].entries[0].responses[0].status, 200)
  assert.match(report.results[9].issues.join(), /Entry script .*MIME/)
  assert.ok(!requests.some((url) => url.startsWith('/wrong.js')))
  for (const i of [0, 1, 2, 3]) assert.match(report.results[i].issues.join(), /Wrong HTML/)
  assert.match(report.results[2].issues.join(), /body text/)
  assert.match(report.results[3].issues.join(), /entry scripts/)
  assert.match(report.results[6].issues.join(), /MIME/)
  assert.match(report.results[7].issues.join(), /bytes/)
  assert.doesNotMatch(JSON.stringify(report), /SECRET|Old page/)
})

test('bad redirects and HEAD-only failures cannot pass or forward the query off site', async (t) => {
  const site = await fixture(t, { ...spa, ...help }, {}, '/site/')
  await site.build()
  const doc = await site.read('help/index.html')
  let hits = 0
  const other = await serve(t, (_, res) => {
    hits++
    res.end()
  })
  const origin = await serve(t, (req, res) => {
    const head = req.method === 'HEAD'
    if (req.url.includes('/help?'))
      return res.writeHead(308, { location: head ? '/site/help/' : other + '/private?token=SECRET' }).end()
    res.writeHead(head ? 500 : 200, { 'content-type': head ? 'text/plain' : 'text/html' }).end(doc)
  })
  const report = await checkRoutes({
    dist: dist(site),
    origin,
    config: { routes: [route('/help?token=SECRET', 'static')] },
  })
  const row = report.results[0]
  assert.equal(report.ok, false)
  assert.equal(hits, 0)
  assert.equal(row.responses.length, 4)
  assert.match(
    row.issues.join(),
    /GET unexpected Location.*HEAD unexpected Location.*HEAD expected 200.*MIME/,
  )
  assert.doesNotMatch(JSON.stringify(report), /SECRET/)
})

test('invalid input fails before requests and local output cannot escape dist', async (t) => {
  const site = await fixture(t, { ...spa, ...help })
  await site.build()
  let hits = 0
  const origin = await serve(t, (_, res) => {
    hits++
    res.end()
  })
  const config = { routes: [route('/dashboard', 'spa')] }
  for (const bad of ['//example.com', '/../x', '/%2e%2e/x', '/\\host', 'https://example.com', '/new\nline'])
    await assert.rejects(
      checkRoutes({ dist: dist(site), origin, config: { routes: [...config.routes, route(bad, 'spa')] } }),
      /Invalid route/,
    )
  for (const bad of [origin + '/site/', 'file:///tmp', 'http://user@example.org', origin + '?secret'])
    await assert.rejects(checkRoutes({ dist: dist(site), origin: bad, config }), /origin/)
  await assert.rejects(checkRoutes({ dist: dist(site), origin, config: { routes: [] } }), /routes/)
  await assert.rejects(
    checkRoutes({ dist: dist(site), origin, config, previous: { version: 2 } }),
    /manifest|sidepages/,
  )
  await symlink(join(site.root, 'index.html'), join(dist(site), 'alias'))
  await assert.rejects(
    checkRoutes({ dist: dist(site), origin, config: { routes: [route('/alias', 'spa')] } }),
    /outside/,
  )
  await writeFile(
    join(dist(site), 'sidepages.json'),
    JSON.stringify({
      version: 1,
      base: '/',
      pages: { '/': '../index.html' },
      spa: null,
      notFound: null,
      staticScopes: [],
    }),
  )
  await assert.rejects(checkRoutes({ dist: dist(site), origin, config }), /Invalid static output/)
  assert.equal(hits, 0)
})

test('dedicated SPA prefixes and body checks distinguish shell content from browser views', async (t) => {
  const site = await fixture(t, { ...spa, ...home, ...help }, { spa: { scope: '/app/' } }, '/base/')
  await site.build()
  const config = {
    routes: [
      route('/app?return=secret', 'spa'),
      route('/app/#/settings', 'spa'),
      route('/apple', 'spa'),
      route('/', 'static', 'Home'),
      route('/app/login', 'spa', 'SPA'),
      route('/help/missing/', '404', 'Custom missing'),
    ],
  }
  const report = await checkRoutes({ dist: dist(site), config })
  assert.deepEqual(
    report.results.map((r) => r.issues.length),
    [0, 0, 1, 0, 1, 0],
  )
  assert.equal(report.results[0].redirect, '/base/app/?…')
  assert.equal(report.results[1].prediction.file, 'app/index.html')
  assert.match(report.results[2].prediction.rule, /outside spa.scope/)
  assert.match(report.results[4].issues[0], /Body text/)
  assert.doesNotMatch(JSON.stringify(report), /secret|settings/)
  const view = { selector: 'h1', text: 'App' }
  const base = { dist: dist(site), config: { routes: [{ url: '/app/', expect: 'spa', view }] } }
  await assert.rejects(checkRoutes({ ...base, origin: 'https://example.invalid' }), /--browser/)
  await assert.rejects(checkRoutes({ ...base, browser: true }), /--origin/)
  await assert.rejects(checkRoutes({ ...base, sources: [{}] }), /onPagesResolved/)
  await assert.rejects(
    checkRoutes({ ...base, browser: true, origin: 'https://example.invalid', config }),
    /view assertion/,
  )
})

test('a declared body marker cannot be satisfied by head, scripts, hidden nodes or template content', async (t) => {
  const site = await fixture(t, { ...spa })
  await site.build()
  await writeFile(
    join(dist(site), 'index.html'),
    '<title>Secret</title><body><script>let s="Secret"</script><div hidden>Secret</div><template>Secret</template><h1>Public &amp; open</h1></body>',
  )
  const config = { routes: [route('/', 'spa', 'Secret'), route('/', 'spa', 'Public & open')] }
  const report = await checkRoutes({ dist: dist(site), config })
  assert.deepEqual(
    report.results.map((r) => r.issues.length),
    [1, 0],
  )
})
