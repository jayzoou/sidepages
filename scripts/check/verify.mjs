import { digest, documentInfo, spaces } from './document.mjs'
import { setTimeout as delay } from 'node:timers/promises'

export function label(path) {
  return path.replace(/\?.*?(?=#|$)/, '?…').replace(/#.*$/, '#…')
}

export function scriptLabel(src) {
  if (src.startsWith('inline:')) return '(inline)'
  try {
    const url = new URL(src, 'https://local.invalid/')
    return ['http:', 'https:'].includes(url.protocol) ? url.pathname : '(embedded)'
  } catch {
    return '(invalid)'
  }
}

const upper = (url) => url.replace(/%[\da-f]{2}/gi, (s) => s.toUpperCase())
async function readBody(response) {
  const chunks = []
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > 8 * 1024 * 1024) throw RangeError('Response larger than 8 MiB')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

// Never follow a Location from the network. Probe only the original address
// and the canonical destination predicted from this local build.
export async function verifyHttp(origin, target, rule, baseline, row, known) {
  const { start, redirect, final } = target
  const { issues, responses } = row
  const status = rule.expect === '404' ? 404 : 200
  for (const path of redirect ? [start, final] : [start]) {
    const moving = path !== final
    let get
    for (const method of ['GET', 'HEAD']) {
      const seen = { method, path: label(path) }
      responses.push(seen)
      try {
        const res = await fetch(origin + path, {
          method,
          redirect: 'manual',
          signal: AbortSignal.timeout(10000),
          headers: { accept: rule.expect === 'asset' ? '*/*' : 'text/html' },
        })
        seen.status = res.status
        seen.mime = res.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? ''
        const location = res.headers.get('location')
        const body = await readBody(res)
        if (res.status !== (moving ? 308 : status))
          issues.push(method + ' expected ' + (moving ? 308 : status) + ', received ' + res.status)
        if (location !== null) {
          const url = new URL(location, origin + path)
          seen.location = url.origin === origin ? label(url.pathname + url.search + url.hash) : '(external)'
          if (!moving || upper(url.href) !== upper(origin + redirect))
            issues.push(method + ' unexpected Location or lost query')
        } else if (moving) issues.push(method + ' missing Location')
        if (method === 'HEAD') {
          if (get && seen.mime !== get.mime) issues.push('GET and HEAD MIME differ')
          continue
        }
        get = seen
        if (moving || !baseline) continue
        if (baseline.mime && !baseline.mime.split('|').includes(seen.mime))
          issues.push('Expected MIME ' + baseline.mime + ', received ' + (seen.mime || '(none)'))
        if (!baseline.document) {
          if (baseline.hash !== digest(body)) issues.push('Asset bytes differ from build')
          continue
        }
        const doc = documentInfo(body)
        seen.scripts = doc.scripts.map(scriptLabel)
        seen.matchesBuild = doc.fingerprint === baseline.document.fingerprint
        if (!seen.matchesBuild) {
          seen.servedFile = known.get(doc.fingerprint)
          const scripts = JSON.stringify(doc.scripts) !== JSON.stringify(baseline.document.scripts)
          issues.push(
            'Wrong HTML for ' +
              row.prediction.file +
              (seen.servedFile ? ', received ' + seen.servedFile : '') +
              (scripts ? ' (entry scripts differ)' : ' (document differs)') +
              '. Check fallback rewrites, stale CDN content and the deployed build.',
          )
        }
        if (rule.text && !doc.text.includes(spaces(rule.text))) issues.push('Missing expected body text')
      } catch (error) {
        issues.push(
          method + ' ' + (error instanceof RangeError ? error.message : 'request, timeout or redirect error'),
        )
      }
    }
  }
}

// Resolve scripts from the trusted local document only. Never request a URL
// injected by a broken deployment, nor follow third-party script sources.
export async function verifyScripts(origin, base, target, scripts, read, cache, row) {
  for (const src of new Set(scripts)) {
    const url = new URL(src, origin + target.final)
    if (url.origin !== origin || !url.pathname.startsWith(base) || !/\.[cm]?js$/i.test(url.pathname)) continue
    const path = url.pathname + url.search
    if (!cache.has(path)) {
      const check = { path: label(path), responses: [], issues: [] }
      const file = decodeURIComponent(url.pathname.slice(base.length))
      const bytes = read(file)
      if (!bytes) check.issues.push('Missing entry script in build')
      else
        await verifyHttp(
          origin,
          { start: path, final: path },
          { expect: 'asset' },
          {
            mime: 'text/javascript|application/javascript|application/ecmascript|text/ecmascript',
            hash: digest(bytes),
          },
          check,
        )
      cache.set(path, check)
    }
    const check = cache.get(path)
    row.entries.push(check)
    for (const issue of check.issues) row.issues.push('Entry script ' + check.path + ' ' + issue)
  }
}

// A correct SPA shell cannot prove that the router actually showed the right
// view. A caller can also pass an existing Playwright page controlled by a SW.
export async function verifyView(page, origin, target, rule, row) {
  const expected = origin + target.final + target.hash
  row.browser = []
  for (const action of ['open', 'reload']) {
    const check = { action }
    row.browser.push(check)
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
      const node = page.locator(rule.view.selector)
      await node.waitFor({ state: 'visible', timeout: 5000 })
      // A lazy route can initially display a loading label in the same element.
      const deadline = Date.now() + 3000
      do {
        check.matchesView = spaces(await node.innerText({ timeout: 3000 })) === spaces(rule.view.text)
        if (check.matchesView) break
        await delay(100)
      } while (Date.now() < deadline)
      if (!check.matchesView || !(await node.isVisible())) {
        check.matchesView = false
        row.issues.push(action + ' wrong rendered view' + (check.worker ? ' (Service Worker)' : ''))
      }
      if (upper(page.url()) !== upper(expected)) row.issues.push(action + ' browser URL changed')
    } catch {
      row.issues.push(action + ' navigation failed or expected element is not uniquely visible')
    }
  }
}
