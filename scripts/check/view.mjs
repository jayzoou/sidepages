import { setTimeout as delay } from 'node:timers/promises'

const upper = (url) => url.replace(/%[\da-f]{2}/gi, (s) => s.toUpperCase())

// Execute in the page. Only return a reason, never the actual text or a selector.
function inspect(nodes, { text, unobstructed }) {
  if (nodes.length !== 1) return nodes.length ? 'ambiguous' : 'missing'
  const node = nodes[0]
  const rect = node.getBoundingClientRect()
  if (
    !rect.width ||
    !rect.height ||
    !node.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  )
    return 'hidden'
  const normalize = (s) => s.replace(/\s+/g, ' ').trim()
  if (text !== undefined && normalize(node.innerText ?? node.textContent) !== normalize(text)) return 'text'
  if (!unobstructed) return 'ok'
  const left = Math.max(0, rect.left),
    right = Math.min(innerWidth, rect.right)
  const top = Math.max(0, rect.top),
    bottom = Math.min(innerHeight, rect.bottom)
  if (left >= right || top >= bottom) return 'offscreen'
  // Don't click, scroll, or dismiss UI. A partly visible target can still pass.
  for (const [x, y] of [
    [0.5, 0.5],
    [0.2, 0.2],
    [0.8, 0.2],
    [0.2, 0.8],
    [0.8, 0.8],
  ]) {
    const front = node.getRootNode().elementFromPoint(left + (right - left) * x, top + (bottom - top) * y)
    if (node.contains(front)) return 'ok'
  }
  return 'covered'
}

// Track the current navigation only. A declared readiness signal takes precedence
// over network activity, e.g. in a dashboard with a long-running poll.
function trackRequests(page, origin) {
  const pending = new Set()
  let changed = 0
  function start(req) {
    if (['fetch', 'xhr'].includes(req.resourceType()) && new URL(req.url()).origin === origin) {
      pending.add(req)
      changed = Date.now()
    }
  }
  function finish(req) {
    if (pending.delete(req)) changed = Date.now()
  }
  page.on('request', start)
  page.on('requestfinished', finish)
  page.on('requestfailed', finish)
  return {
    get pending() {
      return pending.size
    },
    get changed() {
      return changed
    },
    stop() {
      page.off('request', start)
      page.off('requestfinished', finish)
      page.off('requestfailed', finish)
    },
  }
}

async function observe(page, view, network, check) {
  const { assertions = [view], ready, stableMs = 300, timeoutMs = 5000, unobstructed = false } = view
  const deadline = Date.now() + timeoutMs
  let since
  do {
    const [signal, ...results] = await Promise.all([
      ready ? page.locator(ready).evaluateAll(inspect, {}) : 'ok',
      ...assertions.map(({ selector, text }) =>
        page.locator(selector).evaluateAll(inspect, { text, unobstructed }),
      ),
    ])
    check.ready = ready ? signal : network.pending ? 'pending requests' : 'ok'
    check.assertions = results
    const now = Date.now()
    if (check.ready === 'ok' && results.every((r) => r === 'ok')) {
      since ??= now
      if (!ready) since = Math.max(since, network.changed)
      if (now - since >= stableMs) return true
    } else since = undefined
    await delay(Math.min(75, Math.max(0, deadline - now)))
  } while (Date.now() < deadline)
  return false
}

// A caller can supply a page already controlled by a Service Worker.
export async function verifyView(page, origin, target, rule, row, screenshot) {
  const expected = origin + target.final + target.hash
  row.browser = []
  for (const action of ['open', 'reload']) {
    const check = { action, matchesView: false }
    row.browser.push(check)
    const network = trackRequests(page, origin)
    const before = row.issues.length
    try {
      const options = { waitUntil: 'load', timeout: 10000 }
      const response =
        action === 'open'
          ? await page.goto(origin + target.start + target.hash, options)
          : await page.reload(options)
      check.status = response?.status()
      check.worker = response?.fromServiceWorker()
      if (check.status !== (rule.expect === '404' ? 404 : 200))
        row.issues.push(action + ' browser status mismatch')
      check.matchesView = await observe(page, rule.view, network, check)
      if (!check.matchesView) {
        const failed = check.assertions.flatMap((reason, i) =>
          reason === 'ok' ? [] : ['#' + (i + 1) + ' ' + reason],
        )
        const reason =
          check.ready !== 'ok'
            ? 'not ready (' + check.ready + ')'
            : failed.length
              ? 'wrong rendered view ' + failed.join(', ')
              : 'view not stable'
        row.issues.push(action + ' ' + reason + (check.worker ? ' (Service Worker)' : ''))
      }
      if (upper(page.url()) !== upper(expected)) row.issues.push(action + ' browser URL changed')
    } catch {
      row.issues.push(action + ' navigation or view evaluation failed')
    } finally {
      network.stop()
    }
    if (screenshot && row.issues.length > before) check.screenshot = await screenshot(page, row.index, action)
  }
}
