import type { PageEntry, ResolvedPage } from './entries.js'
import type { DocumentDefaults } from './data.js'

/** Register a single SidePages adapter after the Vite framework plugin. */
export interface Options {
  /** Keep the SPA in hybrid mode, or build a standalone static site. @default 'hybrid' */
  mode?: 'hybrid' | 'static'
  /** Page directory relative to the Vite root. @default 'src/static-pages' */
  dir?: string
  /** Scan MDX alongside framework files. Use true with the optional @mdx-js/rollup peer or 'external' with your existing compiler. @default false */
  mdx?: boolean | 'external'
  /** Persist built-in MDX transforms in Vite cacheDir during builds. @default true */
  mdxCache?: boolean
  /** Opt in to deterministic page caching. Change this key when external inputs change. */
  renderCache?: string
  /** Pages per isolated worker on large builds. False keeps rendering on the main thread. */
  renderBatchSize?: number | false
  /** Directory index stems. Defaults to index and, for MDX, also Index. */
  indexNames?: readonly string[]
  /** Default wrapper factory module, relative to Vite root. Directory mode only. */
  wrap?: string
  /** Resolve a scanned template once. Return false to skip it. Dynamic paths retain [param] segments. */
  resolvePage?: (
    page: Readonly<Pick<PageEntry, 'path' | 'source'>>,
  ) => Pick<PageEntry, 'head' | 'wrap'> | false | undefined
  /** Explicit sources instead of scanning dir. */
  entries?: () => readonly PageEntry[] | Promise<readonly PageEntry[]>
  document?: DocumentDefaults
  /** Build-only snapshot. Asset paths are relative to outDir. */
  onPagesResolved?: (pages: readonly ResolvedPage[]) => void | Promise<void>
  /** Limit HTML fallback to this path prefix. Configure the router separately. */
  spa?: { scope: string }
  /** Return 404 for unknown pages under these prefixes. Hybrid mode only. */
  staticScopes?: string[]
  /** Enable all normal pages or exact generated URLs such as /help/ without base. @default false */
  hydrate?: boolean | string[]
}

/** Public sidepages.json map. URL keys omit base, files are relative to dist. */
export interface Manifest {
  version: 1
  base: string
  pages: Record<string, string>
  staticScopes: string[]
  spa: { scope: string; fallback: string } | null
  notFound: string | null
}

/** @internal */
export function segment(s: string) {
  if (!s || s === '.' || s === '..' || /[%/\\?#\x00-\x1f]/.test(s))
    throw Error('Invalid path segment: ' + JSON.stringify(s))
  return s.normalize('NFC')
}

/** @internal */
export function normalized(path: string) {
  if (!path.startsWith('/') || path.startsWith('//')) throw Error('Invalid path: ' + path)
  if (path === '/') return '/'
  const parts = path.slice(1).split('/')
  if (!parts.at(-1)) parts.pop()
  return (
    '/' +
    parts.map((p) => encodeURIComponent(segment(decodeURIComponent(p)))).join('/') +
    (path.endsWith('/') ? '/' : '')
  )
}

const reserved = /^\/(?:api(?:\/|$)|%40|node_modules(?:\/|$)|__vite)/

/** @internal */
export function checkBase(base: string) {
  if (typeof base !== 'string' || !base.startsWith('/') || base.startsWith('//'))
    throw Error('SidePages requires an absolute path base')
  try {
    if (normalized(base) !== base) throw Error()
  } catch {
    throw Error('Invalid SidePages base. Use a canonical absolute path such as /site/')
  }
}

/** @internal */
export function scope(path: string) {
  if (typeof path !== 'string') throw Error('SidePages scope must be a string')
  let value: string
  try {
    value = normalized(path)
  } catch {
    throw Error('Invalid SidePages scope: ' + path)
  }
  if (reserved.test(value)) throw Error('Reserved SidePages scope: ' + path)
  return value.endsWith('/') ? value : value + '/'
}

/** @internal */
export function plan(
  options: Options,
  base: string,
  pages: Manifest['pages'],
  notFound: string | null,
): Manifest {
  checkBase(base)
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw Error('Expected SidePages options object')
  const { mode = 'hybrid', spa, staticScopes = [] } = options
  for (const key of Object.keys(options))
    if (
      ![
        'mode',
        'dir',
        'spa',
        'staticScopes',
        'hydrate',
        'mdx',
        'mdxCache',
        'renderCache',
        'renderBatchSize',
        'indexNames',
        'wrap',
        'resolvePage',
        'entries',
        'document',
        'onPagesResolved',
      ].includes(key)
    )
      throw Error('Unsupported option: ' + key)
  const { hydrate = false } = options
  if (Array.isArray(hydrate)) {
    for (const path of hydrate) {
      if (typeof path !== 'string' || !Object.hasOwn(pages, path)) {
        const raw = String(path).split(/[?#]/)[0]!
        const candidates = [raw, ...(raw.startsWith(base) ? ['/' + raw.slice(base.length)] : [])]
        const hint = candidates
          .map((p) => (p.endsWith('/') ? p : p + '/'))
          .find((p) => Object.hasOwn(pages, p))
        throw Error(
          'Unknown hydrate target "' +
            String(path) +
            '". ' +
            (hint ? 'Did you mean "' + hint + '"? ' : '') +
            'Use an exact static URL with a trailing slash and no Vite base.',
        )
      }
    }
  } else if (typeof hydrate !== 'boolean') throw Error('hydrate must be a boolean or an array of static URLs')
  if (mode !== 'static' && mode !== 'hybrid') throw Error('Invalid SidePages mode')
  if (mode === 'static' && (spa || options.staticScopes)) throw Error('SPA options require hybrid mode')
  if (!Array.isArray(staticScopes)) throw Error('staticScopes must be an array of paths')
  const prefixes = Array.from(staticScopes, scope)
  if (spa !== undefined) {
    if (!spa || typeof spa !== 'object' || Array.isArray(spa) || typeof spa.scope !== 'string')
      throw Error('Missing spa.scope')
    for (const key of Object.keys(spa)) if (key !== 'scope') throw Error('Unsupported option: spa.' + key)
  }
  const prefix = scope(spa?.scope ?? '/')
  if (prefix.startsWith('/assets/')) throw Error('Reserved spa.scope: ' + prefix)
  if (prefix !== '/') {
    if (
      prefixes.some((p) => p.startsWith(prefix) || prefix.startsWith(p)) ||
      Object.keys(pages).some((p) => p.startsWith(prefix))
    )
      throw Error(
        'Static route conflicts with SPA scope ' +
          prefix +
          '. Move the static page outside this prefix or change spa.scope.',
      )
  }
  const fallback =
    prefix === '/'
      ? pages['/']
        ? '__spa.html'
        : 'index.html'
      : decodeURIComponent(prefix.slice(1)) + 'index.html'
  return {
    version: 1,
    base,
    pages,
    staticScopes: prefixes,
    notFound,
    spa: mode === 'static' ? null : { scope: prefix, fallback },
  }
}

/** @internal */
export type Result =
  | { kind: 'pass' | 'invalid' | 'missing' }
  | { kind: 'static' | 'spa'; file: string }
  | { kind: 'redirect'; location: string }

// Shared with the Apache generator. A specific quality overrides broader wildcards.
/** @internal */
export const htmlRanges = ['text/html', 'text/[*]', '[*]/[*]'].map((type) => {
  const start = '(?:^|,)[ \\t]*' + type + '(?=[ \\t]*(?:;|,|$))'
  return {
    range: new RegExp(start, 'i'),
    refused: new RegExp(start + '[^,]*;[ \\t]*q[ \\t]*=[ \\t]*0(?:[.]0{0,3})?[ \\t]*(?:;|,|$)', 'i'),
  }
})

/** @internal */
export function acceptsHtml(accept: string) {
  if (!accept.trim()) return true
  for (const { range, refused } of htmlRanges) if (range.test(accept)) return !refused.test(accept)
  return false
}

// A dotted username or release number is not necessarily a file.
/** @internal */
export const assetSuffix =
  /[.](?:[cm]?[jt]sx?|vue|svelte|css|scss|sass|less|styl|pcss|map|json|xml|webmanifest|manifest|wasm|html?|txt|md|csv|pdf|zip|gz|br|tar|avif|bmp|gif|ico|jpe?g|png|svgz?|webp|tiff?|woff2?|eot|otf|ttf|mp[34]|webm|wav|ogg|ogv|m4[av]|vtt)$/i
/** @internal */
export function isAsset(path: string) {
  return path.startsWith('/assets/') || assetSuffix.test(path)
}

/** @internal */
export function requestPath(base: string, url: string, method = 'GET') {
  if (method !== 'GET' && method !== 'HEAD') return null
  const pathname = url.split('?', 1)[0]!
  if (!pathname.startsWith(base)) return null
  const path = normalized(pathname.slice(base.length - 1))
  return reserved.test(path) ? null : path
}

/** @internal */
export function pageUrl(path: string) {
  return path.endsWith('/index.html') ? path.slice(0, -10) : path.endsWith('/') ? path : path + '/'
}

/** @internal */
export function match(site: Manifest, url: string, method = 'GET', accept = '*/*'): Result {
  let path: string | null
  try {
    path = requestPath(site.base, url, method)
  } catch {
    return { kind: 'invalid' }
  }
  if (!path) return { kind: 'pass' }
  const cut = url.indexOf('?')
  const query = cut < 0 ? '' : url.slice(cut)
  const canonical = pageUrl(path)
  const file = site.pages[canonical]
  const spa = site.spa
  if (path !== canonical && (file || (spa && spa.scope !== '/' && path === spa.scope.slice(0, -1))))
    return { kind: 'redirect', location: site.base + canonical.slice(1) + query }
  if (file) return { kind: 'static', file }
  if (!acceptsHtml(accept) || isAsset(path) || site.staticScopes.some((p) => canonical.startsWith(p)))
    return { kind: 'missing' }
  if (spa && path.startsWith(spa.scope)) return { kind: 'spa', file: spa.fallback }
  return { kind: 'missing' }
}
