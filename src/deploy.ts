import { checkBase, match, htmlRanges, isAsset, assetSuffix, type Manifest } from './core/routes.js'
export type { Manifest }

// Bind to an immutable file store. No Node APIs or framework imports in this entry.
/** Read one exact, decoded public file and preserve its MIME type. Return null on a miss. */
export type ReadAsset = (file: string) => Response | null | Promise<Response | null>
/** Create a Fetch handler. A null result delegates to the host or upstream proxy. */
export function staticHandler(site: Manifest, read: ReadAsset) {
  if (site.version !== 1) throw Error('Unsupported SidePages manifest')
  checkBase(site.base)
  if (!site.base.endsWith('/')) throw Error('Expected a trailing slash in SidePages manifest base')
  return async (request: Request): Promise<Response | null> => {
    const url = new URL(request.url)
    const method = request.method
    const route = match(site, url.pathname + url.search, method, request.headers.get('accept') ?? '*/*')
    if (route.kind === 'pass') return null
    if (route.kind === 'invalid') return new Response(null, { status: 400 })
    if (route.kind === 'redirect')
      return new Response(null, { status: 308, headers: { Location: route.location } })
    const send = (asset: Response, status = 200) =>
      new Response(method === 'HEAD' ? null : asset.body, { status, headers: asset.headers })
    const file = decodeURIComponent(url.pathname.slice(site.base.length))
    if (file && !file.endsWith('/')) {
      const asset = await read(file)
      if (asset?.ok) return send(asset)
    }
    if (route.kind === 'static' || route.kind === 'spa') {
      const asset = await read(route.file)
      if (!asset?.ok) throw Error('Missing SidePages output: ' + route.file)
      return send(asset)
    }
    if (site.notFound && !isAsset('/' + file)) {
      const error = await read(site.notFound)
      if (error?.ok) return send(error, 404)
    }
    return new Response(null, { status: 404 })
  }
}

// RewriteRule matches decoded bytes. Escape punctuation and non-ASCII before
// interpolating a manifest path into a quoted Apache directive.
function pattern(path: string) {
  return Array.from(new TextEncoder().encode(decodeURIComponent(path)), (byte) => {
    const c = String.fromCharCode(byte)
    return /[A-Za-z0-9/_-]/.test(c) ? c : '\\x' + byte.toString(16).padStart(2, '0')
  }).join('')
}

/** Return Apache 2.4 directory rules for the given build without writing files. */
export function apacheRules(site: Manifest) {
  if (site.version !== 1) throw Error('Unsupported SidePages manifest')
  const { base, spa, notFound } = site
  if (
    !/^\/(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*$/.test(base) ||
    (notFound !== null && notFound !== '404.html') ||
    (spa && !/^(?:__spa\.html|(?:[a-zA-Z0-9_-][a-zA-Z0-9._-]*\/)*index\.html)$/.test(spa.fallback))
  )
    throw Error('Apache requires simple ASCII base and fallback paths. Use staticHandler for other paths.')
  const lines = [
    '# SidePages · Apache 2.4 · place in the deployed base directory',
    'Options -Indexes -MultiViews',
    'DirectorySlash Off',
    'DirectoryIndex disabled',
    'RewriteEngine On',
    'RewriteBase ' + base,
    'RewriteCond %{REQUEST_METHOD} !^(GET|HEAD)$',
    'RewriteRule ^ - [END]',
    'RewriteRule ^(?:api(?:/|$)|@|node_modules(?:/|$)|__vite) - [END]',
    'RewriteCond %{THE_REQUEST} "\\s[^?\\s]*(?:%2f|%5c|%25|%00)" [NC]',
    'RewriteRule ^ - [R=400,END]',
    'ErrorDocument 404 "Not found"',
  ]
  if (notFound)
    lines.push(
      `<If "%{REQUEST_URI} !~ m#(?:(?i:${assetSuffix.source})|^${pattern(base)}assets/)#">`,
      '  ErrorDocument 404 ' + base + notFound,
      '</If>',
    )
  for (const path of Object.keys(site.pages)) {
    const dir = pattern(path.slice(1))
    if (dir) lines.push('RewriteRule "^(' + dir.slice(0, -1) + ')$" "' + base + '$1/" [R=308,END]')
    lines.push(
      'RewriteRule "^(' + dir + ')index[.]html$" "' + base + '$1" [R=308,END]',
      'RewriteRule "^(' + dir + ')$" "$1index.html" [END]',
    )
  }
  lines.push('RewriteCond %{REQUEST_FILENAME} -f', 'RewriteRule ^ - [END]')
  if (spa && spa.scope !== '/')
    lines.push('RewriteRule "^(' + pattern(spa.scope.slice(1, -1)) + ')$" "' + base + '$1/" [R=308,END]')
  lines.push('RewriteRule "(?:^assets/|(?i:' + assetSuffix.source + '))" - [R=404,END]')
  for (const scope of site.staticScopes)
    lines.push(
      'RewriteRule "^' + (scope === '/' ? '' : pattern(scope.slice(1, -1)) + '(?:/|$)') + '" - [R=404,END]',
    )
  if (spa) {
    const fallback = 'RewriteRule "^' + pattern(spa.scope.slice(1)) + '" "' + spa.fallback + '" [END]'
    lines.push('RewriteCond %{HTTP_ACCEPT} "^[[:space:]]*$"', fallback)
    for (const { range, refused } of htmlRanges) {
      lines.push(
        'RewriteCond %{HTTP_ACCEPT} "' + refused.source.replaceAll('\\/', '/') + '" [NC]',
        'RewriteRule ^ - [R=404,END]',
        'RewriteCond %{HTTP_ACCEPT} "' + range.source.replaceAll('\\/', '/') + '" [NC]',
        fallback,
      )
    }
  }
  lines.push('RewriteRule ^ - [R=404,END]')
  return lines.join('\n') + '\n'
}
