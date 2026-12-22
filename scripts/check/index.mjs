import { realpathSync } from 'node:fs'
import { manifest, changes, predict, output, advice } from './routes.mjs'
import { digest, documentInfo, spaces } from './document.mjs'
import { label, scriptLabel, verifyHttp, verifyScripts, verifyView } from './verify.mjs'

const nonempty = (s) => typeof s === 'string' && s.trim() !== ''
const fields = (obj, allowed) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.keys(obj).every((key) => allowed.includes(key))

function validate(config, origin, browser) {
  if (
    !fields(config, ['routes', 'staticPrefixes']) ||
    !Array.isArray(config.routes) ||
    !config.routes.length ||
    (config.staticPrefixes !== undefined && !Array.isArray(config.staticPrefixes))
  )
    throw Error('Expected a non-empty routes array and optional staticPrefixes')
  for (const [i, rule] of config.routes.entries()) {
    if (
      !fields(rule, ['url', 'expect', 'text', 'mime', 'view']) ||
      !nonempty(rule.url) ||
      !/^\/(?!\/)/.test(rule.url) ||
      /[\\\x00-\x1f]/.test(rule.url) ||
      /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(rule.url.split(/[?#]/)[0]) ||
      !['spa', 'static', '404', 'asset'].includes(rule.expect) ||
      (rule.text !== undefined && !nonempty(rule.text)) ||
      (rule.expect === 'asset'
        ? !nonempty(rule.mime) || rule.text !== undefined || rule.view !== undefined
        : rule.mime !== undefined) ||
      (rule.view !== undefined &&
        (!fields(rule.view, ['selector', 'text']) ||
          !nonempty(rule.view.selector) ||
          !nonempty(rule.view.text)))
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

function baseline(root, rule, row) {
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
  row.expectedScripts = document.scripts.map(scriptLabel)
  if (rule.text && !document.text.includes(spaces(rule.text))) row.issues.push('Body text not found in build')
  return { document, mime: 'text/html' }
}

export async function checkRoutes({ dist, config, previous, sources = [], origin, browser }) {
  origin = validate(config, origin, browser)
  const root = realpathSync(dist)
  const site = manifest(JSON.parse(output(root, 'sidepages.json')?.toString() ?? 'null'))
  if (previous !== undefined) manifest(previous)
  if (!Array.isArray(sources) || sources.some((s) => !nonempty(s?.output) || !nonempty(s?.source)))
    throw Error('Expected an onPagesResolved array in --sources')
  const files = new Map(sources.map(({ output, source }) => [output, source]))
  const warnings = changes(site, previous, config.staticPrefixes)
  const results = []
  const scripts = new Map()
  const known = new Map()
  if (origin) {
    for (const file of [site.spa?.fallback, site.pages['/'], site.notFound]) {
      const body = file && output(root, file)
      if (body) known.set(documentInfo(body).fingerprint, file)
    }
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
      issues: [],
    }
    results.push(row)
    if (prediction.kind !== rule.expect) {
      row.issues.push('Expected ' + rule.expect + ', got ' + prediction.kind + '. ' + advice(prediction))
      continue
    }
    const local = baseline(root, rule, row)
    if (!origin || row.issues.length) continue
    await verifyHttp(origin, target, rule, local, row, known)
    if (local?.document && !row.issues.length) {
      await verifyScripts(
        origin,
        site.base,
        target,
        local.document.scripts,
        (file) => output(root, file),
        scripts,
        row,
      )
    }
    if (rule.view && !row.issues.length) {
      const page = await browser.newPage()
      try {
        await verifyView(page, origin, target, rule, row)
      } finally {
        await page.close()
      }
    }
  }
  return {
    ok: results.every((row) => !row.issues.length),
    mode: origin ? 'live' : 'offline',
    warnings,
    results,
  }
}
