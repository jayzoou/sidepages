import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { observePage } from './browser-check.mjs'

test('Chromium checks the actual navigation and keeps failed script and CSS responses fatal', async (t) => {
  const html = '<title>Blog</title><h1>Blog</h1><main>Correct</main>'
  const wrong = html.replace('Correct', 'Incorrect')
  const withCSS = html + '<link rel="stylesheet" href="/page.css?key=secret">'
  const withJS = html + '<script src="/page.js?key=secret"></script>'
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const [label, documents, resource, reason] of [
    ['temporary', [503, html]],
    ['persistent', [503, 503, html], null, /503/],
    ['wrong page', [wrong, html], null, /differs/],
    ['wrong on retry', [503, wrong, html], null, /differs/],
    ['asset 503', [withCSS], 503, /503/],
    ['wrong CSS after recovery', [503, withCSS], 'body{display:none}', /differs/],
    ['asset 200', [withCSS], 'body{display:none}', /differs/],
    ['script 200', [withJS], 'void 0', /differs/],
  ]) {
    await t.test(label, async (t) => {
      const seen = [],
        rows = []
      const expected = resource ? documents.find((value) => typeof value === 'string') : html
      const requests = (documents[0] === 503 ? 2 : 1) + Number(Boolean(resource))
      const server = createServer((req, res) => {
        const path = req.url.split('?')[0]
        const doc = path === '/blog/'
        if (path === '/favicon.ico') return res.writeHead(204).end()
        seen.push(path)
        const value = doc ? documents.shift() : resource
        res.writeHead(typeof value === 'number' ? value : 200, {
          'Content-Type': doc ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript',
          'Retry-After': '0',
          'X-GitHub-Request-Id': 'test-id',
          'Set-Cookie': 'key=secret',
        })
        res.end(typeof value === 'string' ? value : 'temporary secret')
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      t.after(() => server.close())
      const url = 'http://127.0.0.1:' + server.address().port + '/blog/?token=secret#target'
      const page = await browser.newPage({ viewport: { width: 390, height: 850 } })
      t.after(() => page.close())
      const { navigate } = observePage(page, {
        live: true,
        engine: 'chromium',
        log: (row) => rows.push(row),
        read: (u) => Buffer.from(u === url ? expected : '/* expected */'),
      })
      const run = () => navigate(url, () => page.goto(url))
      if (reason) await assert.rejects(run, reason)
      else await run()
      assert.equal(seen.length, requests)
      assert.equal(
        rows.some((row) => row.result === 'failed'),
        Boolean(reason),
      )
      if (!reason) assert.equal(rows.at(-1).result, 'recovered')
      assert.equal(rows[0].headers['x-github-request-id'], 'test-id')
      assert.equal(rows[0].width, 390)
      assert.doesNotMatch(JSON.stringify(rows), /secret|Incorrect/)
    })
  }
})
