import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chromium } from 'playwright-core'
import { createServer, preview } from 'vite'

for (const name of ['react-mdx', 'vue-entries', 'vue-mdx']) {
  for (const dev of [true, false]) {
    test(name + (dev ? ' dev' : ' preview'), async (t) => {
      const root = 'examples/' + name
      const listen = { host: '127.0.0.1', port: 0 }
      const server = dev
        ? await createServer({ root, server: listen })
        : await preview({ root, preview: listen })
      t.after(() => server.close())
      if (dev) await server.listen()
      const browser = await chromium.launch()
      t.after(() => browser.close())
      const page = await browser.newPage()
      page.setDefaultTimeout(8000)
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error' || /hydration|mismatch/i.test(m.text())) errors.push(m.text())
      })
      const url = server.resolvedUrls.local[0]
      const response = await fetch(url)
      assert.match(await response.text(), /<h1(?: [^>]*)?>Notebook<\/h1>/)
      await page.goto(url)
      if (name !== 'vue-mdx') assert.equal(await page.locator('article').getAttribute('data-path'), '/')
      await page.getByRole('button').click()
      await page.getByText('Count 1').waitFor()
      const scripts = []
      page.on('request', (r) => {
        if (r.resourceType() === 'script') scripts.push(r.url())
      })
      await page.getByRole('link', { name: 'help page' }).click()
      await page.waitForURL(url + 'help/')
      await page.waitForLoadState()
      assert.equal(await page.title(), 'Help')
      assert.equal(await page.locator('h1').innerText(), 'Help')
      if (!dev) assert.deepEqual(scripts, [])
      assert.deepEqual(errors, [])
    })
  }
}
