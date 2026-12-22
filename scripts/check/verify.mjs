import { compareAsset, digest, documentInfo, spaces } from './document.mjs'
export { verifyView } from './view.mjs'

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
    const directory301 =
      moving && baseline?.policy?.allowDirectory301 && start.split('?')[0] + '/' === final.split('?')[0]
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
        if (res.status !== (moving ? 308 : status) && !(directory301 && res.status === 301))
          issues.push(method + ' expected ' + (moving ? 308 : status) + ', received ' + res.status)
        if (location !== null) {
          const url = new URL(location, origin + path)
          seen.location = url.origin === origin ? label(url.pathname + url.search + url.hash) : '(external)'
          if (!moving || upper(url.href) !== upper(origin + redirect))
            issues.push(method + ' unexpected Location or lost query')
        } else if (moving) issues.push(method + ' missing Location')
        if (method === 'HEAD') {
          if (get && directory301 && seen.status !== get.status)
            issues.push('GET and HEAD redirect status differ')
          if (directory301 && seen.status === 301 && !issues.length)
            row.differences.push({ kind: 'directory-301', path: seen.path })
          if (get && seen.mime !== get.mime) issues.push('GET and HEAD MIME differ')
          continue
        }
        get = seen
        if (moving || !baseline) continue
        if (baseline.mime && !baseline.mime.split('|').includes(seen.mime))
          issues.push('Expected MIME ' + baseline.mime + ', received ' + (seen.mime || '(none)'))
        if (!baseline.document) {
          const match = compareAsset(body, baseline)
          seen.matchesBuild = match === 'ok'
          if (match === 'script-comment') row.differences.push({ kind: match, path: seen.path })
          else if (!seen.matchesBuild) issues.push('Asset bytes differ from build')
          continue
        }
        const doc = documentInfo(body)
        seen.scripts = doc.scripts.map(scriptLabel)
        seen.styles = doc.styles.map(scriptLabel)
        seen.matchesBuild = doc.fingerprint === baseline.document.fingerprint
        if (
          !seen.matchesBuild &&
          baseline.policy &&
          documentInfo(body, baseline.policy).fingerprint === baseline.normalized
        ) {
          row.differences.push({ kind: 'html-metadata', path: seen.path })
        } else if (!seen.matchesBuild) {
          seen.servedFile = known.get(doc.fingerprint)
          const scripts = JSON.stringify(doc.scripts) !== JSON.stringify(baseline.document.scripts)
          const wrong = seen.servedFile || scripts || doc.text !== baseline.document.text
          issues.push(
            (wrong ? 'Wrong HTML for ' : 'Deployment HTML differs for ') +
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

// Only use URLs from the trusted local build, never from the received document.
export async function verifyAssets(origin, base, target, document, read, cache, policy, row) {
  // Resolve relative paths offline without contacting any host.
  let hydration
  const host = origin ?? 'https://local.invalid'
  const root = new URL(document.base ?? '', host + target.final)
  for (const [kind, sources] of [
    ['script', document.scripts],
    ['stylesheet', document.styles],
  ]) {
    const css = kind === 'stylesheet'
    for (const src of new Set(sources)) {
      if (!css && src.startsWith('inline:')) continue
      const url = new URL(src, root)
      if (
        url.origin !== host ||
        !url.pathname.startsWith(base) ||
        (!css && !/\.[cm]?js$/i.test(url.pathname))
      )
        continue
      const path = url.pathname + url.search
      const key = kind + ' ' + path
      if (!cache.has(key)) {
        const check = { path: label(path), responses: [], issues: [], differences: [] }
        const file = decodeURIComponent(url.pathname.slice(base.length))
        const bytes = read(file)
        let asset
        if (!bytes) check.issues.push('Missing ' + kind + ' in build')
        else if (origin) {
          asset = {
            mime: css
              ? 'text/css'
              : 'text/javascript|application/javascript|application/ecmascript|text/ecmascript',
            hash: digest(bytes),
            length: bytes.length,
            comments: css ? undefined : policy?.scriptComments,
          }
          await verifyHttp(origin, { start: path, final: path }, { expect: 'asset' }, asset, check)
        }
        cache.set(key, { check, asset })
      }
      const { check, asset } = cache.get(key)
      if (!css && src === document.hydrationSrc && asset)
        hydration = { url: origin + path, path: check.path, asset }
      ;(css ? row.styles : row.entries).push(check)
      row.differences.push(...check.differences)
      for (const issue of check.issues)
        row.issues.push((css ? 'Stylesheet ' : 'Entry script ') + check.path + ' ' + issue)
    }
  }
  return hydration
}
