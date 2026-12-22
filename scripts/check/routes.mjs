import { readFileSync, realpathSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { inside } from '../../dist/core/paths.js'
import { isAsset, match, normalized, pageUrl, plan, scope } from '../../dist/core/routes.js'

export function manifest(site) {
  if (
    site?.version !== 1 ||
    !site.base?.endsWith('/') ||
    !site.pages ||
    Array.isArray(site.pages) ||
    typeof site.pages !== 'object' ||
    !Array.isArray(site.staticScopes) ||
    ![null, '404.html'].includes(site.notFound)
  )
    throw Error('Invalid sidepages.json (expected v1)')
  const { spa, pages, staticScopes, base } = site
  for (const [path, file] of Object.entries(pages)) {
    if (
      normalized(path) !== path ||
      !path.endsWith('/') ||
      file !== decodeURIComponent(path.slice(1)) + 'index.html'
    )
      throw Error('Invalid static output in sidepages.json')
  }
  // Only accept the same fallback and scopes that the builder could emit.
  const expected = plan(
    spa ? { spa: { scope: spa.scope }, staticScopes } : { mode: 'static' },
    base,
    pages,
    site.notFound,
  )
  if (
    expected.spa?.fallback !== spa?.fallback ||
    expected.spa?.scope !== spa?.scope ||
    JSON.stringify(expected.staticScopes) !== JSON.stringify(staticScopes) ||
    (!spa && spa !== null)
  )
    throw Error('Invalid fallback or scopes in sidepages.json')
  return site
}

export function localFile(root, name) {
  const file = resolve(root, name)
  if (!inside(root, file)) throw Error('File outside build directory')
  if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return
  if (!inside(root, realpathSync(file))) throw Error('Symlink outside build directory')
  return file
}

export function output(root, name) {
  const file = localFile(root, name)
  if (file) return readFileSync(file)
}

export function changes(site, previous, allowed) {
  const warnings = []
  if (previous) {
    for (const path of Object.keys(previous.pages)) {
      if (!site.pages[path]) {
        const next = match(site, site.base + path.slice(1))
        warnings.push({ code: 'removed', path, now: next.kind, file: next.file })
      }
    }
    for (const key of ['base', 'spa', 'staticScopes']) {
      if (JSON.stringify(previous[key]) !== JSON.stringify(site[key]))
        warnings.push({ code: 'changed', key, before: previous[key], now: site[key] })
    }
  }
  const prefixes = allowed?.map(scope)
  if (prefixes || previous) {
    for (const path of Object.keys(site.pages)) {
      if (!previous?.pages[path] && !prefixes?.some((p) => path.startsWith(p)))
        warnings.push({ code: 'added', path, file: site.pages[path] })
    }
  }
  return warnings
}

// Only pathname and search travel over HTTP. Keep the fragment for browser checks.
export function predict(root, site, url, sources) {
  const input = new URL('https://local.invalid' + site.base + url.slice(1))
  const start = input.pathname + input.search
  const first = match(site, start)
  const redirect = first.kind === 'redirect' ? first.location : undefined
  const route = redirect ? match(site, redirect) : first
  const final = redirect ?? start
  const path = final.split('?')[0].slice(site.base.length - 1)
  const prediction = { kind: route.kind, file: route.file, rule: route.kind }
  if (route.kind === 'missing' || route.kind === 'spa') {
    const name = decodeURIComponent(path.slice(1))
    if (name && !name.endsWith('/') && localFile(root, name)) {
      prediction.file = name
      prediction.kind = name === site.spa?.fallback ? 'spa' : 'asset'
      prediction.rule = 'file'
    } else if (route.kind === 'missing') {
      prediction.kind = '404'
      const canonical = pageUrl(normalized(path))
      const prefix = site.staticScopes.find((s) => canonical.startsWith(s))
      prediction.rule = isAsset(path)
        ? 'asset'
        : prefix
          ? 'staticScopes ' + prefix
          : site.spa
            ? 'outside spa.scope ' + site.spa.scope
            : 'static mode'
      if (site.notFound && !isAsset(path)) prediction.file = site.notFound
    }
  }
  if (prediction.kind === 'static') prediction.source = sources.get(prediction.file)
  return { start, final, hash: input.hash, redirect, prediction }
}

export function advice(result) {
  switch (result.kind) {
    case 'static':
      return 'Move this static page or update the protected URL. Hash routes share the same document.'
    case 'spa':
      return 'Check the SPA fallback. Reserve removed URLs with staticScopes or an explicit host rule.'
    case '404':
      return 'Check staticScopes, spa.scope and asset-like paths.'
    case 'asset':
      return 'A file in the build takes priority over the fallback.'
    case 'pass':
      return 'Reserved or delegated path. Check the upstream separately.'
    case 'invalid':
      return 'Invalid URL encoding or path segment. Avoid encoded separators and percent signs.'
  }
}
