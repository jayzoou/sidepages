import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'

const transient = new Set([502, 503, 504])
const evidence = [
  'retry-after',
  'age',
  'x-cache',
  'x-served-by',
  'x-github-request-id',
  'x-fastly-request-id',
  'content-type',
  'content-length',
  'date',
  'server',
]
const sha256 = (body) => createHash('sha256').update(body).digest('hex')
// finalize.mjs inserts the revision immediately before the canonical link.
const marker = /<meta name="site-revision" content="([a-f0-9]{40})">(?=<link rel="canonical" href="|<\/head>)/
export function pathOnly(url) {
  const parsed = new URL(url)
  return ['http:', 'https:'].includes(parsed.protocol) ? parsed.pathname : parsed.protocol
}

// No cookies, query parameters, fragments, raw exception messages or page text in CI.
export function report(event) {
  console.warn('Pages verification', JSON.stringify(event))
  if (process.env.GITHUB_ACTIONS && event.result === 'recovered')
    console.warn('::warning::Pages GET recovered on its second attempt. See the first response above.')
}

export function retryDelay(value, now = Date.now()) {
  if (!value) return 1000
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - now
  if (Number.isNaN(ms)) return 1000
  // Do not retry sooner than requested or hold up the entire browser suite.
  return ms > 10000 ? null : Math.max(0, ms)
}

// Resolve only files from our build. Never read filesystem paths supplied by the server.
export function buildFiles(manifest) {
  const files = new Map(Object.entries(manifest.pages))
  files.set(manifest.spa.scope, manifest.spa.fallback)
  files.set('/missing/', manifest.notFound)
  files.set('/sidepages.json', 'sidepages.json')
  files.set('/sitemap.xml', 'sitemap.xml')
  return (url) => {
    const path = pathOnly(url)
    if (!path.startsWith(manifest.base)) throw Error('Outside website base')
    const key = path.slice(manifest.base.length - 1)
    const file = files.get(key) ?? (/^\/assets\/[\w-]+\.(js|css)$/.test(key) && key.slice(1))
    if (!file) throw Error('Unexpected website path ' + path)
    return readFileSync('dist/' + file)
  }
}

// Only a single, direct, live GET can be repeated. Check the body of the response
// the browser actually received, including after recovery and on the 404 page.
export async function verifyGet({
  url,
  request,
  expected,
  status = 200,
  live,
  context,
  log = report,
  sleep = delay,
  revision,
  waitForRevision = false,
  verified,
}) {
  const target = new URL(url)
  target.hash = ''
  let attempt = 0
  let waits = 0
  for (;;) {
    const start = Date.now()
    const row = {
      ...context,
      utc: new Date(start).toISOString(),
      path: target.pathname,
      method: 'GET',
      attempt: ++attempt,
    }
    const fail = (reason) => {
      log({ ...row, result: 'failed', reason })
      throw Error('Pages ' + target.pathname + ' ' + (row.status ?? 'network') + ' ' + reason)
    }
    let response
    try {
      response = await request(attempt)
    } catch {
      row.elapsedMs = Date.now() - start
      fail('request failed')
    }
    const { headers, body } = response
    row.elapsedMs = Math.max(0, Math.round(Date.now() - (response.started || start)))
    row.status = response.status
    row.headers = Object.fromEntries(
      evidence.filter((k) => headers[k]).map((k) => [k, headers[k].slice(0, 160)]),
    )
    if (body) {
      row.bytes = body.length
      row.sha256 = sha256(body)
    }
    if (response.redirected || response.url !== target.href || response.method !== 'GET')
      fail('unexpected navigation')
    // Firefox exposes the HTTP 304 for a reload. Trust it only in the same page,
    // for the exact URL and ETag of a previously byte-checked 200. Never reuse
    // that proof for a fresh 200, a different query or a failed first attempt.
    if (response.status === 304) {
      const previous = verified?.get(target.href)
      if (
        status !== 200 ||
        !expected ||
        !previous ||
        body?.length ||
        previous.etag !== headers.etag ||
        previous.digest !== sha256(expected)
      )
        fail('unverified cache response')
      return expected
    }
    verified?.delete(target.href)
    if (live && attempt === 1 && status === 200 && transient.has(response.status)) {
      const ms = retryDelay(headers['retry-after'])
      if (ms !== null) {
        log({ ...row, result: 'retry', delayMs: ms })
        await sleep(ms)
        continue
      }
    }
    if (response.status !== status) fail('expected HTTP ' + status)
    if (!body) fail('missing response body')
    const mime = headers['content-type']?.split(';')[0].trim().toLowerCase()
    const type = target.pathname.endsWith('.json')
      ? /^(application\/json)$/
      : target.pathname.endsWith('.xml')
        ? /^(text|application)\/xml$/
        : target.pathname.endsWith('.js')
          ? /^(text|application)\/(javascript|ecmascript)$/
          : target.pathname.endsWith('.css')
            ? /^text\/css$/
            : /^text\/html$/
    if (!type.test(mime)) fail('wrong content type')
    if (!expected) fail('unexpected resource')
    if (!body.equals(expected)) {
      row.expectedSha256 = sha256(expected)
      // Local builds omit the Actions marker. Only that exact metadata may differ.
      const html = mime === 'text/html' ? body.toString() : ''
      const match = marker.exec(html)
      const deployed = match && match.index < html.indexOf('</head>') && match[1]
      const sameDocument =
        deployed &&
        Buffer.from(html.replace(marker, '')).equals(Buffer.from(expected.toString().replace(marker, '')))
      if (!sameDocument) fail('content differs from build')
      if (revision && deployed !== revision) {
        if (!waitForRevision || attempt !== 1 || ++waits >= 25) fail('stale revision')
        log({ ...row, result: 'waiting for revision', deployed, revision })
        await sleep(10000)
        attempt = 0
        continue
      }
    }
    if (verified && status === 200 && headers.etag)
      verified.set(target.href, { etag: headers.etag, digest: sha256(expected) })
    if (attempt > 1) log({ ...row, result: 'recovered' })
    return body
  }
}
