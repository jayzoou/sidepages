import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export async function exercise({ browser, origin, root, dev, vue, hybrid, mdx }) {
  const ctx = await browser.newContext({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  await ctx.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin !== origin || /^\/(api|_vercel)\//.test(url.pathname)) return route.abort()
    return route.continue()
  })
  const row = { errors: [], badResponses: [] }
  const page = await ctx.newPage()
  const path = vue ? '/platforms' : '/await-confirm-dialog'
  const next = vue ? '/youtube-video-downloader' : '/guides'
  const heading = vue ? 'Supported Platforms' : 'How do I await a confirm dialog'
  const after = vue ? 'YouTube Video Downloader' : 'Common React hook problems'
  const h1 = (text) => page.locator('h1').filter({ hasText: text }).first()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (err) => row.errors.push(err.message.slice(0, 130)))
  page.on('response', (res) => {
    const url = new URL(res.url())
    if (url.origin === origin && res.status() >= 400) row.badResponses.push([url.pathname, res.status()])
  })
  async function check(key, test) {
    try {
      row[key] = await test()
    } catch (e) {
      row[key] = false
      row.errors.push(key + ' ' + e.message.split('\n')[0].slice(0, 140))
    }
  }
  try {
    if (dev) {
      const res = await ctx.request.get(origin + '/@vite/client')
      row.client = res.status()
      row.clientType = res.headers()['content-type']
      row.clientJS = res.ok() && (await res.text()).includes('createHotContext')
    }
    await check('open', async () => {
      const res = await page.goto(origin + path, { waitUntil: 'domcontentloaded', timeout: 25000 })
      row.openStatus = res.status()
      await h1(heading).waitFor({ timeout: 14000 })
      return res.status() === 200 && new URL(page.url()).pathname === path
    })
    await check('reload', async () => {
      const res = await page.reload({ waitUntil: 'domcontentloaded', timeout: 20000 })
      row.reloadStatus = res.status()
      await h1(heading).waitFor()
      await page.waitForLoadState('networkidle')
      return res.status() === 200 && new URL(page.url()).pathname === path
    })
    if (row.reload) {
      row.css = await h1(heading).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))
      if (!vue)
        await check('copy', async () => {
          await page.evaluate(() => {
            Object.defineProperty(navigator, 'clipboard', {
              value: {
                writeText: async (text) => {
                  window.copyLength = text.length
                },
              },
            })
          })
          await page.locator('[aria-label="Copy React example"]').first().click()
          await page.waitForFunction(() => window.copyLength > 0)
          return true
        })
      await check('route', async () => {
        await page.evaluate(() => {
          window.draft = 'unsaved'
        })
        await page
          .locator('a[href="' + next + '"]')
          .first()
          .click()
        await h1(after).waitFor()
        const reached = new URL(page.url()).pathname === next
        await page.goBack()
        await h1(heading).waitFor()
        return (
          reached &&
          new URL(page.url()).pathname === path &&
          (await page.evaluate(() => window.draft === 'unsaved'))
        )
      })
      if (dev)
        await check('hmr', async () => {
          const file = join(root, vue ? 'src/views/Platforms.vue' : 'src/pages/GuidePage.tsx')
          const source = readFileSync(file, 'utf8')
          try {
            await page.evaluate(() => {
              window.draft = 'editing'
            })
            writeFileSync(file, source.replace('</h1>', ' PathProbe</h1>'))
            await h1('PathProbe').waitFor()
            return await page.evaluate(() => window.draft === 'editing')
          } finally {
            writeFileSync(file, source)
          }
        })
    }
    if (mdx)
      await check('mdx', async () => {
        const url = origin + '/edits/'
        const file = join(root, 'src/static-pages/edits.mdx')
        const source = readFileSync(file, 'utf8')
        await page.evaluate(() => {
          window.draft = 'working'
        })
        try {
          row.revisions = []
          for (let i = 0; i <= (dev ? 8 : 0); i++) {
            if (i) writeFileSync(file, source.replace('Revision 0', 'Revision ' + i))
            const res = await ctx.request.get(url)
            const text = await res.text()
            const title = text.match(/<h1>Revision (\d+)<\/h1>/)?.[1]
            row.revisions.push(title)
            if (res.status() !== 200 || title !== String(i)) return false
          }
          const doc = await ctx.newPage()
          doc.on('pageerror', (err) => row.errors.push(err.message.slice(0, 130)))
          doc.setDefaultTimeout(8000)
          await doc.goto(url, { waitUntil: 'networkidle' })
          await doc.getByRole('heading', { name: dev ? 'Revision 8' : 'Revision 0' }).waitFor()
          await doc.getByRole('button', { name: 'Clicks 0' }).click()
          await doc.getByRole('button', { name: 'Clicks 1' }).waitFor()
          await doc.close()
          return page.evaluate(() => window.draft === 'working')
        } finally {
          if (dev) writeFileSync(file, source)
        }
      })
    if (hybrid)
      await check('hydrated', async () => {
        const res = await page.goto(origin + '/probe/', { waitUntil: 'domcontentloaded', timeout: 18000 })
        row.ssr = res.status()
        const html = await res.text()
        if (!res.ok()) {
          row.ssrError = html.match(/Cannot read properties of null.{0,60}/)?.[0]
          return false
        }
        const button = page.locator('#sidepages-root button')
        await button.click()
        await page.getByRole('button', { name: 'Clicks 1' }).waitFor()
        return html.includes('sidepages-root') && html.includes('Clicks')
      })
    row.ok = Boolean(
      row.open &&
        row.reload &&
        row.route &&
        row.css > 20 &&
        (vue || row.copy) &&
        (!dev || (row.clientJS && row.hmr)) &&
        (!hybrid || row.hydrated) &&
        (!mdx || row.mdx) &&
        !row.errors.length &&
        !row.badResponses.length,
    )
    return row
  } finally {
    await ctx.close()
  }
}
