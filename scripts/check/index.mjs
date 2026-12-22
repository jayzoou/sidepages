import { realpathSync } from 'node:fs'
import { manifest, changes, predict, output, advice } from './routes.mjs'
import { digest, documentInfo, spaces } from './document.mjs'
import { label, scriptLabel, verifyHttp, verifyAssets, verifyView } from './verify.mjs'

const nonempty = (s) => typeof s === 'string' && s.trim() !== ''
const fields = (obj, allowed) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).every((key) => allowed.includes(key))

function assertion(value) {
  return fields(value, ['selector', 'text']) && nonempty(value.selector) && nonempty(value.text)
}

function validView(view) {
  if (!fields(view, ['selector', 'text', 'assertions', 'ready', 'unobstructed', 'timeoutMs', 'stableMs']))
    return false
  const { selector, text, assertions, ready, unobstructed, timeoutMs = 5000, stableMs = 300 } = view
  const valid =
    assertions === undefined
      ? assertion({ selector, text })
      : selector === undefined &&
        text === undefined &&
        Array.isArray(assertions) &&
        assertions.length > 0 &&
        assertions.every(assertion)
  return (
    valid &&
    (ready === undefined || nonempty(ready)) &&
    (unobstructed === undefined || typeof unobstructed === 'boolean') &&
    Number.isInteger(timeoutMs) &&
    timeoutMs <= 60000 &&
    Number.isInteger(stableMs) &&
    stableMs >= 100 &&
    stableMs < timeoutMs
  )
}

function validate(config, origin, browser) {
  if (
    !fields(config, ['routes', 'staticPrefixes', 'deployment']) ||
    !Array.isArray(config.routes) ||
    !config.routes.length ||
    (config.staticPrefixes !== undefined && !Array.isArray(config.staticPrefixes))
  )
    throw Error('Expected a non-empty routes array and optional staticPrefixes')
  const policy = config.deployment
  if (
    policy !== undefined &&
    (!fields(policy, ['ignoreNonce', 'ignoreMeta', 'scriptComments', 'allowDirectory301']) ||
      (policy.allowDirectory301 !== undefined && typeof policy.allowDirectory301 !== 'boolean') ||
      (policy.ignoreNonce !== undefined && typeof policy.ignoreNonce !== 'boolean') ||
      (policy.ignoreMeta !== undefined &&
        (!Array.isArray(policy.ignoreMeta) || !policy.ignoreMeta.every(nonempty))) ||
      (policy.scriptComments !== undefined &&
        (!Array.isArray(policy.scriptComments) ||
          !policy.scriptComments.every((v) => nonempty(v) && !/[\r\n]/.test(v) && !v.includes('*/')))))
  )
    throw Error('Invalid deployment policy')
  for (const [i, rule] of config.routes.entries()) {
    if (
      !fields(rule, ['url', 'expect', 'text', 'mime', 'view', 'hydrate']) ||
      !nonempty(rule.url) ||
      !/^\/(?!\/)/.test(rule.url) ||
      /[\\\x00-\x1f]/.test(rule.url) ||
      /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(rule.url.split(/[?#]/)[0]) ||
      !['spa', 'static', '404', 'asset'].includes(rule.expect) ||
      (rule.hydrate !== undefined && (rule.expect !== 'static' || typeof rule.hydrate !== 'boolean')) ||
      (rule.text !== undefined && !nonempty(rule.text)) ||
      (rule.expect === 'asset'
        ? !nonempty(rule.mime) || rule.text !== undefined || rule.view !== undefined
        : rule.mime !== undefined) ||
      (rule.view !== undefined && !validView(rule.view))
    )
      throw Error('Invalid route #' + (i + 1) + '. Use a concrete path, expect and valid assertions.')
  }
  if (origin !== undefined) {
    if (!/^https?:\/\/[^/?#@\\\s]+\/?$/.test(origin))
      throw Error('Expected HTTP(S) origin without credentials, base, query or fragment')
    if (config.routes.some((r) => r.view) && !browser)
      throw Error('Rendered views require --browser with --origin')
    if (browser && !config.routes.some((r) => r.view))
      throw Error('--browser requires at least one view assertion')
    return new URL(origin).origin
  }
  if (browser) throw Error('--browser requires --origin')
}

function baseline(root, rule, row, policy, fallback) {
  const { file, kind } = row.prediction
  if (!file) {
    if (rule.text) row.issues.push('No document to verify body text')
    return
  }
  const bytes = output(root, file)
  if (!bytes) {
    row.issues.push('Missing output ' + file)
    return
  }
  if (kind === 'asset') return { hash: digest(bytes), mime: rule.mime.toLowerCase() }
  const document = documentInfo(bytes)
  if (!bytes.toString().trim()) row.issues.push('Empty HTML output ' + file)
  if (kind === 'static' && document.fingerprint === fallback)
    row.issues.push('Static output matches the SPA fallback')
  if (rule.hydrate !== undefined && rule.hydrate !== Boolean(document.hydrationSrc))
    row.issues.push(rule.hydrate ? 'Missing SidePages hydration' : 'Unexpected SidePages hydration')
  row.expectedScripts = document.scripts.map(scriptLabel)
  if (rule.text && !document.text.includes(spaces(rule.text))) row.issues.push('Body text not found in build')
  return {
    document,
    normalized: policy && documentInfo(bytes, policy).fingerprint,
    policy,
    mime: 'text/html',
  }
}

export async function checkRoutes({
  dist,
  config,
  previous,
  sources = [],
  origin,
  browser,
  strict = false,
  screenshot,
}) {
  origin = validate(config, origin, browser)
  const root = realpathSync(dist)
  const site = manifest(JSON.parse(output(root, 'sidepages.json')?.toString() ?? 'null'))
  if (previous !== undefined) manifest(previous)
  if (!Array.isArray(sources) || sources.some((s) => !nonempty(s?.output) || !nonempty(s?.source)))
    throw Error('Expected an onPagesResolved array in --sources')
  const files = new Map(sources.map(({ output, source }) => [output, source]))
  const warnings = changes(site, previous, config.staticPrefixes)
  const results = []
  const assets = new Map()
  const policy = strict ? undefined : config.deployment
  const known = new Map()
  let fallback
  for (const file of [site.spa?.fallback, site.pages['/'], site.notFound]) {
    if (!file || (!origin && file !== site.spa?.fallback)) continue
    const body = output(root, file)
    if (!body) continue
    const hash = documentInfo(body).fingerprint
    if (file === site.spa?.fallback) fallback = hash
    known.set(hash, file)
  }
  // Resolve every sample before contacting any host. No router imports.
  const targets = config.routes.map((rule) => predict(root, site, rule.url, files))
  for (const [index, rule] of config.routes.entries()) {
    const target = targets[index]
    const { start, redirect, prediction } = target
    const row = {
      index: index + 1,
      url: label(rule.url),
      expect: rule.expect,
      path: label(start),
      redirect: redirect && label(redirect),
      prediction,
      responses: [],
      entries: [],
      styles: [],
      differences: [],
      issues: [],
    }
    results.push(row)
    if (prediction.kind !== rule.expect) {
      row.issues.push('Expected ' + rule.expect + ', got ' + prediction.kind + '. ' + advice(prediction))
      continue
    }
    const local = baseline(root, rule, row, policy, fallback)
    if (row.issues.length) continue
    if (origin) await verifyHttp(origin, target, rule, local, row, known)
    let entry
    if (local?.document && !row.issues.length) {
      entry = await verifyAssets(
        origin,
        site.base,
        target,
        local.document,
        (file) => output(root, file),
        assets,
        policy,
        row,
      )
    }
    if (origin && rule.view && rule.hydrate && !entry && !row.issues.length)
      row.issues.push('Browser hydration checks require a same-origin JS entry under base')
    if (origin && rule.view && !row.issues.length) {
      const page = await browser.newPage()
      try {
        await verifyView(page, origin, target, rule, row, screenshot, rule.hydrate ? entry : undefined)
      } finally {
        await page.close()
      }
    }
    for (const change of row.differences) warnings.push({ code: 'deployment', index: row.index, ...change })
  }
  return {
    ok: results.every((row) => !row.issues.length),
    mode: origin ? 'live' : 'offline',
    warnings,
    results,
  }
}
