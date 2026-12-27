import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { publishedManifest } from './target.mjs'
import { retryDelay, verifyGet } from './verify.mjs'

const url = 'https://example.org/sidepages/docs/blog/?token=PRIVATE'
const expected = Buffer.from('<title>Blog</title><main>right article</main>')
const wrong = Buffer.from('<title>Blog</title><main>PRIVATE</main>')
function fixture(steps, options = {}) {
  const rows = [],
    waits = []
  const run = () =>
    verifyGet({
      url,
      live: true,
      expected,
      log: (row) => rows.push(row),
      sleep: async (ms) => waits.push(ms),
      async request() {
        const step = steps.shift()
        if (!step) throw Error('Unexpected retry')
        return {
          url,
          status: 200,
          method: 'GET',
          body: expected,
          headers: { 'content-type': 'text/html' },
          ...step,
        }
      },
      ...options,
    })
  return { run, rows, waits }
}

test('one bounded live GET recheck preserves evidence without logging secrets', async () => {
  for (const status of [502, 503, 504]) {
    const { run, rows, waits } = fixture([
      {
        status,
        body: wrong,
        headers: {
          'x-github-request-id': 'request',
          'retry-after': '2',
          'set-cookie': 'PRIVATE',
          age: '12',
          'x-cache': 'MISS',
        },
      },
      {},
    ])
    await run()
    assert.deepEqual(waits, [2000])
    assert.deepEqual(
      rows.map((r) => [r.result, r.status, r.attempt]),
      [
        ['retry', status, 1],
        ['recovered', 200, 2],
      ],
    )
    assert.equal(rows[0].headers['x-github-request-id'], 'request')
    assert.equal(rows[0].bytes, wrong.length)
    assert.equal(rows[0].sha256.length, 64)
    assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|token|set-cookie/)
  }
})
test('wrong 200, redirects, 404, non-GET and resource failures cannot be retried into success', async () => {
  for (const step of [
    { body: wrong },
    { status: 404 },
    { status: 429 },
    { status: 500 },
    { status: 503, method: 'POST' },
    { status: 503, redirected: true },
    { status: 503, url: url + 'x' },
    { status: 503, headers: { 'retry-after': '11' } },
    { headers: { 'content-type': 'text/plain' } },
    { body: null },
  ]) {
    const { run, rows, waits } = fixture([step, {}])
    await assert.rejects(run)
    assert.deepEqual(waits, [])
    assert.equal(rows.length, 1)
    assert.equal(rows[0].result, 'failed')
  }
  for (const opts of [{ live: false }, { status: 404 }]) {
    const f = fixture([{ status: 503 }, {}], opts)
    await assert.rejects(f.run)
    assert.deepEqual(f.waits, [])
  }
})
test('recovery must match bytes on the second attempt, including the 404 body', async () => {
  for (const step of [{ status: 503 }, { body: wrong }, { status: 404 }, { body: null }]) {
    const { run, rows, waits } = fixture([{ status: 503 }, step, {}])
    await assert.rejects(run)
    assert.deepEqual(
      rows.map((r) => r.result),
      ['retry', 'failed'],
    )
    assert.deepEqual(waits, [1000])
  }
  await assert.rejects(fixture([{ status: 404, body: wrong }], { status: 404 }).run, /differs/)
})
test('a network exception is redacted and cannot be mistaken for a 503', async () => {
  const { run, waits, rows } = fixture([], {
    request: async () => {
      throw Error('PRIVATE ' + url)
    },
  })
  await assert.rejects(run, /network request failed/)
  assert.deepEqual(waits, [])
  assert.doesNotMatch(JSON.stringify(rows), /PRIVATE|token/)
})
test('Retry-After supports HTTP dates without unbounded waits', () => {
  const now = Date.parse('Mon, 01 Jun 2026 09:00:00 GMT')
  assert.equal(retryDelay('Mon, 01 Jun 2026 09:00:05 GMT', now), 5000)
  assert.equal(retryDelay('Mon, 01 Jun 2026 09:01:00 GMT', now), null)
  assert.equal(retryDelay('bad', now), 1000)
})
test('wait only for the revision of an otherwise identical homepage', async () => {
  const revision = 'a'.repeat(40)
  const home = (sha, text = 'right') =>
    Buffer.from('<head><meta name="site-revision" content="' + sha + '"></head><main>' + text + '</main>')
  const opts = { expected: home(revision), revision, waitForRevision: true }
  const stale = 'b'.repeat(40)
  const f = fixture([{ body: home(stale) }, { body: opts.expected }], opts)
  await f.run()
  assert.deepEqual(f.waits, [10000])
  for (const sha of [stale, revision]) {
    const g = fixture([{ body: home(sha, 'wrong') }, { body: opts.expected }], opts)
    await assert.rejects(g.run, /differs/)
    assert.deepEqual(g.waits, [])
  }
})
test('live bootstrap never treats a wrong 200 as pending deployment', async (t) => {
  const manifest = JSON.parse(readFileSync('dist/sidepages.json'))
  for (const broken of ['', 'sidepages.json', 'sitemap.xml']) {
    const calls = []
    const server = createServer((req, res) => {
      const name = req.url.slice(manifest.base.length)
      calls.push(name)
      const body = readFileSync('dist/' + (name || 'index.html'))
      res.writeHead(200, {
        'content-type': name.endsWith('.json') ? 'application/json' : name ? 'application/xml' : 'text/html',
      })
      res.end(name === broken ? Buffer.concat([body, wrong]) : body)
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const origin = 'http://127.0.0.1:' + server.address().port + manifest.base
    const rows = []
    await assert.rejects(
      publishedManifest(manifest, origin, '', (row) => rows.push(row)),
      /differs/,
    )
    assert.equal(rows.length, 1)
    assert.equal(rows[0].status, 200)
    assert.equal(rows[0].path, manifest.base + broken)
    assert.equal(calls.filter((c) => c === broken).length, 1)
  }
})

test('304 requires a previously verified body and validator, and never excuses a mismatched 200', async () => {
  const verified = new Map()
  const headers = { etag: 'W/"v1"', 'content-type': 'text/html' }
  const cached = { status: 304, body: null, headers }
  const run = (step, opts = {}) => fixture([step], { verified, ...opts }).run()
  await assert.rejects(run(cached), /unverified/)
  await run({ headers })
  await run(cached)
  await assert.rejects(run({ ...cached, headers: { etag: '"v2"' } }), /unverified/)
  await assert.rejects(run(cached, { expected: wrong }), /unverified/)
  await assert.rejects(run({ ...cached, url: url + 'x' }, { url: url + 'x' }), /unverified/)
  await assert.rejects(run({ ...cached, body: wrong }), /unverified/)
  await assert.rejects(run({ headers, body: wrong }), /differs/)
  await assert.rejects(run(cached), /unverified/)
  await run({ headers })
  await assert.rejects(fixture([{ status: 503 }, cached], { verified }).run, /unverified/)
})

test('the generated canonical links follow the revision marker, and all other bytes must match', async () => {
  const revision = 'a'.repeat(40)
  const marker = '<meta name="site-revision" content="' + revision + '">'
  const anchor = '<link rel="canonical"'
  const original = readFileSync('dist/index.html', 'utf8').replace(
    /<meta name="site-revision" content="[a-f0-9]{40}">/,
    '',
  )
  assert.ok(original.includes(anchor))
  const deployed = original.replace(anchor, marker + anchor)
  const opts = { expected: Buffer.from(original), revision }
  await fixture([{ body: Buffer.from(deployed) }], opts).run()
  for (const html of [
    deployed.replace(marker, marker + marker),
    deployed.replace('rel="canonical" href="', 'rel="canonical" href="/wrong'),
    deployed.replace('</body>', 'Wrong page</body>'),
    deployed.replace(revision, 'b'.repeat(40)),
  ]) {
    const check = fixture([{ body: Buffer.from(html) }], opts)
    await assert.rejects(check.run, /differs|stale revision/)
    assert.deepEqual(check.waits, [])
  }
})
