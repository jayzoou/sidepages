import { pathOnly, report, verifyGet } from './verify.mjs'

async function received(res) {
  const req = res.request()
  return {
    started: req.timing().startTime,
    url: res.url(),
    status: res.status(),
    method: req.method(),
    redirected: !!req.redirectedFrom(),
    headers: res.headers(),
    body: await res.body().catch(() => null),
  }
}

export function observePage(page, { engine, live, read, log = report, sleep, revision }) {
  const errors = []
  const pending = []
  const verified = new Map()
  const httpErrors = new WeakSet()
  const context = (type) => ({ client: engine, width: page.viewportSize().width, type })
  const main = (r) => r.isNavigationRequest() && r.frame() === page.mainFrame()
  page.on('pageerror', (e) => errors.push('Page error ' + e.name + ' at ' + pathOnly(page.url())))
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return
    // Chromium/WebKit also log failed HTTP responses. The response handler
    // accounts for those, including expected 404s and recovered navigations.
    if (
      /^Failed to load resource: the server responded with a status of (404|502|503|504)\b/i.test(msg.text())
    )
      return
    errors.push('Console error at ' + pathOnly(page.url()))
  })
  page.on('requestfailed', (r) => {
    if (main(r) || httpErrors.has(r)) return
    log({
      ...context(r.resourceType()),
      utc: new Date().toISOString(),
      method: r.method(),
      path: pathOnly(r.url()),
      elapsedMs: Math.round(Date.now() - r.timing().startTime),
      result: 'request failed',
    })
    errors.push('Failed resource ' + pathOnly(r.url()))
  })
  page.on('response', (res) => {
    const r = res.request()
    if (main(r)) return
    if (res.status() >= 400) httpErrors.add(r)
    const checkBytes = ['script', 'stylesheet'].includes(r.resourceType())
    if (res.status() < 400 && !checkBytes) return
    pending.push(
      (async () => {
        const row = await received(res)
        let expected
        if (checkBytes && [200, 304].includes(res.status())) {
          try {
            expected = read(r.url())
          } catch {
            /* record the unknown resource below */
          }
        }
        await verifyGet({
          url: r.url(),
          expected,
          verified,
          live: false,
          context: context(r.resourceType()),
          log,
          request: async () => row,
        })
      })().catch((e) => errors.push(e.message)),
    )
  })
  async function flush() {
    while (pending.length) await Promise.all(pending.splice(0))
    if (errors.length) throw Error([...new Set(errors)].join('\n'))
  }
  async function navigate(url, action, status = 200) {
    await flush()
    await verifyGet({
      url,
      expected: read(url),
      verified,
      live,
      status,
      context: context('document'),
      revision,
      log,
      sleep,
      async request(attempt) {
        let response
        const capture = (res) => {
          if (!response && main(res.request())) response = res
        }
        page.on('response', capture)
        try {
          if (attempt === 1) await action()
          else if (page.url() === url) await page.reload()
          else await page.goto(url)
        } catch (error) {
          // A failed document can still have response headers and a status.
          if (!response || response.status() < 400) throw error
        } finally {
          page.off('response', capture)
        }
        if (!response) throw Error('Missing document response')
        return received(response)
      },
    })
    await flush()
  }
  return { navigate, flush }
}
