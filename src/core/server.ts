import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  normalizePath,
  type Connect,
  type ViteDevServer,
  type PreviewServer,
  type EnvironmentModuleNode,
} from 'vite'
import {
  acceptsHtml,
  assetSuffix,
  isAsset,
  requestPath,
  pageUrl,
  match,
  scope,
  type Manifest,
  type Options,
} from './routes.js'
import type { PageEntry } from './entries.js'
import { expand, manifestFile, scan, type Discovery, type Page } from './pages.js'
import { renderPage } from './batch.js'
import { documentHtml, type Adapter } from './render.js'

function proxied(proxy: string[], url: string) {
  return proxy.some((key) => (key.startsWith('^') ? new RegExp(key).test(url) : url.startsWith(key)))
}

export const reloadModule = 'virtual:sidepages/reload.js'

// Runs before Vite transforms imports. A navigation can have a business query
// such as ?url, while an actual module request usually accepts */*.
function devPagePath(req: Connect.IncomingMessage, url: string, config: ViteDevServer['config']) {
  const dest = req.headers['sec-fetch-dest']
  const navigation = dest && dest !== 'empty'
  if (navigation && !['document', 'iframe', 'frame', 'fencedframe'].includes(String(dest))) return null
  if (req.headers.accept === 'text/x-vite-ping') return null
  const path = requestPath(config.base, url, req.method)
  if (!path || (assetSuffix.test(path) && !path.endsWith('/index.html'))) return null
  if (navigation || /\btext\/html\b/i.test(req.headers.accept ?? '')) return path
  const cut = url.indexOf('?')
  if (cut >= 0 && /(?:^|&)(?:import|raw|url|worker|sharedworker|inline)=?(?:&|$)/.test(url.slice(cut + 1)))
    return null
  // A fetch of the URL exported by ?url no longer carries the module query.
  if (
    path.endsWith('.mdx') ||
    (!path.endsWith('/') &&
      !path.endsWith('/index.html') &&
      statSync(join(config.root, decodeURIComponent(path)), { throwIfNoEntry: false })?.isFile())
  )
    return null
  return path
}

function middleware(
  site: () => Manifest,
  proxy: string[],
  publicRoot: string,
  serve: (
    file: string,
    spa: boolean,
    status: number,
    req: Connect.IncomingMessage,
    res: import('node:http').ServerResponse,
    next: Connect.NextFunction,
  ) => Promise<void>,
): Connect.NextHandleFunction {
  return (req, res, next) => {
    const url = req.url ?? '/'
    if (proxied(proxy, url)) return next()
    try {
      const manifest = site()
      const result = match(manifest, url, req.method, req.headers.accept)
      if (result.kind === 'pass') return next()
      if (result.kind === 'invalid') {
        res.writeHead(400).end()
        return
      }
      if (result.kind === 'redirect') {
        res.writeHead(308, { Location: result.location }).end()
        return
      }
      // Allow extensionless public files through to Vite before applying a fallback.
      if (publicRoot && (result.kind === 'missing' || result.kind === 'spa')) {
        const relative = decodeURIComponent(url.split('?')[0]!.slice(manifest.base.length))
        if (relative && statSync(join(publicRoot, relative), { throwIfNoEntry: false })?.isFile())
          return next()
      }
      if (result.kind === 'missing') {
        // Vite's MPA middleware serves assets and dev modules without a SPA fallback.
        const path = decodeURIComponent(url.split('?')[0]!.slice(manifest.base.length))
        // In dev, Vite can still find the source index by any of these names.
        if (manifest.spa?.scope !== '/' && ['', 'index', 'index.html'].includes(path)) {
          if (manifest.notFound && path !== 'index.html')
            return void serve(manifest.notFound, false, 404, req, res, next).catch(next)
          res.writeHead(404).end()
          return
        }
        if (isAsset('/' + path) || !manifest.notFound) return next()
        return void serve(manifest.notFound, false, 404, req, res, next).catch(next)
      }
      if (result.kind === 'static' || result.kind === 'spa')
        void serve(result.file, result.kind === 'spa', 200, req, res, next).catch(next)
    } catch (error) {
      next(error as Error)
    }
  }
}

function track(server: ViteDevServer, source: string, dependencies: Set<string>, styles = false) {
  const seen = new Set<EnvironmentModuleNode>()
  const links = new Set<string>()
  function visit(node?: EnvironmentModuleNode) {
    if (!node || seen.has(node)) return
    seen.add(node)
    if (node.file) dependencies.add(normalizePath(node.file))
    for (const dep of node.importedModules) visit(dep)
    if (
      styles &&
      /\.(css|scss|sass|less|styl|pcss)(\?|$)/.test(node.url) &&
      !/[?&](inline|url|raw)\b/.test(node.url)
    )
      links.add(server.config.base + node.url.replace(/^\//, ''))
  }
  visit(server.environments.ssr.moduleGraph.getModuleById(source))
  return links
}

export function dev(
  server: ViteDevServer,
  options: Options,
  adapter: Adapter,
  modules: Map<string, string>,
  scriptFor: (source: string) => string,
) {
  const { config } = server
  const discover = (rows?: readonly PageEntry[]) => scan(config, options, adapter.extensions, modules, rows)
  const dir = normalizePath(resolve(config.root, options.dir ?? 'src/static-pages')) + '/'
  const load = (file: string) => server.ssrLoadModule('/' + file.slice(normalizePath(config.root).length + 1))
  // A create/change pair can be coalesced, even with identical size and mtime.
  // Keep content fingerprints across route rediscovery, but never cache page HTML.
  const fingerprints = new Map<string, string>()
  const loading = new Map<string, Promise<unknown>>()
  async function fingerprint(file: string) {
    return createHash('sha256')
      .update(await readFile(file))
      .digest('hex')
  }
  async function render(page: Page) {
    const file = page.source
    const entry = () => (page.id === file ? load(file) : server.ssrLoadModule(page.id))
    if (!file.endsWith('.mdx')) return renderPage(adapter, page, entry)
    for (let attempt = 0; attempt < 3; attempt++) {
      let before: string | undefined
      const markup = await renderPage(adapter, page, async () => {
        // Finish any older transform before invalidating it. Vite may otherwise
        // share its pending SSR result with a request for the new text.
        while (loading.has(file)) await loading.get(file)!.catch(() => {})
        const task = (async () => {
          before = await fingerprint(file)
          if (fingerprints.get(file) !== before) {
            for (const env of [server.environments.ssr, server.environments.client])
              env.moduleGraph.onFileChange(file)
            fingerprints.set(file, before)
          }
          return entry()
        })()
        loading.set(file, task)
        try {
          return await task
        } finally {
          loading.delete(file)
        }
      })
      if (before === (await fingerprint(file))) return markup
    }
    throw Error('MDX changed repeatedly while rendering ' + page.path + '. Reload after saving.')
  }
  const proxy = Object.keys(config.server.proxy ?? {})
  const app = options.spa && scope(options.spa.scope)
  let discovery: Promise<Discovery> | undefined
  let checking: Promise<readonly PageEntry[]> | undefined
  // Share in-flight enumeration only among requests for the same candidate templates.
  const pending = new Map<string, Promise<Connect.NextHandleFunction>>()
  function invalidate() {
    discovery = undefined
    checking = undefined
    pending.clear()
    dependencies.clear()
  }
  async function recheck() {
    // Only share concurrent probes. A later request may follow a missed add.
    const probe = (checking ??= Promise.resolve().then(() => options.entries!()))
    try {
      return await probe
    } catch (error) {
      if (options.mode === 'static') throw error
      // A failed extra lookup must not break a previously working SPA route.
      config.logger.warnOnce('[sidepages] Keeping cached routes after entries() failed: ' + String(error))
      return []
    } finally {
      if (checking === probe) checking = undefined
    }
  }
  const dependencies = new Set<string>()
  if (!options.entries) server.watcher.add(dir)
  const ignored = [config.cacheDir, config.build.outDir, 'node_modules'].map(
    (folder) => normalizePath(resolve(config.root, folder)) + '/',
  )
  // Vite's hotUpdate runs after async watchChange hooks and SSR invalidation.
  // Clearing the route cache earlier lets a concurrent request refill it with old data.
  function refresh(file: string, update: boolean) {
    const path = normalizePath(file)
    if (options.entries && !dependencies.has(path)) {
      // Also rediscover explicit entries when sources appear or disappear.
      if (
        update ||
        !path.startsWith(config.root + '/') ||
        path.startsWith(config.root + '/.sidepages-') ||
        ignored.some((prefix) => path.startsWith(prefix))
      )
        return
    } else if (!path.startsWith(dir) && !dependencies.has(path)) return
    if (!update) fingerprints.delete(path)
    invalidate()
    // Only SidePages documents subscribe. Vite treats /index.html as a global reload.
    server.ws.send({ type: 'custom', event: 'sidepages:reload' })
  }
  async function importData(file: string) {
    const mod = await load(file)
    track(server, file, dependencies)
    return mod
  }
  async function prepare(snapshot: Discovery, templates: Discovery['templates']) {
    const project = await expand({ ...snapshot, templates }, importData, true)
    const errorPage = snapshot.templates.find((t) => t.error)
    if (errorPage) project.site.notFound = '404.html'
    const byFile = new Map(project.pages.map((p) => [p.output, p]))
    return middleware(
      () => project.site,
      [],
      config.publicDir,
      async (file, spa, status, req, res, next) => {
        if (spa) {
          req.url = config.base + 'index.html'
          return next()
        }
        const page =
          status === 404 && errorPage
            ? (await expand({ ...snapshot, templates: [errorPage] }, importData, true)).pages[0]!
            : byFile.get(file)!
        // A rapid create/unlink can be coalesced by the filesystem watcher.
        if (!existsSync(page.source)) {
          invalidate()
          return dispatch(req, res, next)
        }
        const markup = await render(page)
        const html = documentHtml(
          markup,
          track(server, page.id === page.source ? page.source : '\0' + page.id, dependencies, true),
          page.head,
          {
            document: options.document,
            warn: (message) => config.logger.warn('[sidepages] ' + page.path + ': ' + message),
            devClient: config.base + '@id/' + reloadModule,
            hydration:
              page.payload === undefined ? undefined : { src: scriptFor(page.id), payload: page.payload },
          },
        )
        res.writeHead(status, {
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Length': Buffer.byteLength(html),
          'Cache-Control': 'no-cache',
        })
        res.end(req.method === 'HEAD' ? undefined : html)
      },
    )
  }
  const dispatch: Connect.NextHandleFunction = (req, res, next) => {
    const url = req.url ?? '/'
    if (proxied(proxy, url)) return next()
    let path
    try {
      path = devPagePath(req, url, config)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!path) return next()
    const cached = discovery
    const lookup = (discovery ??= discover())
    void lookup
      .then(async (snapshot) => {
        if (lookup !== discovery) return dispatch(req, res, next)
        const canonical = pageUrl(path)
        const parts = canonical === '/' ? [] : canonical.slice(1, -1).split('/').map(decodeURIComponent)
        const dedicated = app && app !== '/' && canonical.startsWith(app)
        const candidates = options.entries
          ? snapshot.templates
          : snapshot.templates.filter(
              (t) =>
                !t.error &&
                t.parts.length === parts.length &&
                (!t.keys.length || !dedicated) &&
                (!path.startsWith('/assets/') || t.parts[0] === 'assets') &&
                t.parts.every((p, i) => p.startsWith('[') || p === parts[i]),
            )
        // A fixed page needs no dynamic enumeration. Builds still validate all collisions.
        const fixed = !options.entries && candidates.some((t) => !t.keys.length)
        const selected = fixed ? candidates.filter((t) => !t.keys.length) : candidates
        // Vite can accept HTTP requests before watching nested files. A file
        // created during that scan may never produce an add event. Check a
        // cached miss before returning either a 404 or the SPA document.
        if (cached && !fixed && !dedicated && acceptsHtml(req.headers.accept ?? '')) {
          if (options.entries && !snapshot.paths?.has(canonical)) {
            const rows = await recheck()
            if (lookup !== discovery) return dispatch(req, res, next)
            if (rows.some((row) => row.path === canonical)) {
              invalidate()
              discovery = discover(rows)
              return dispatch(req, res, next)
            }
          } else if (snapshot.folders?.some((changed) => changed(parts))) {
            invalidate()
            return dispatch(req, res, next)
          }
        }
        // Key by template, never by arbitrary SPA paths. An unrelated CMS failure
        // cannot block the Vite client, proxy or routes in another namespace.
        const key = options.entries ? 'explicit' : selected.map((t) => t.source).join('\0')
        let current = pending.get(key)
        if (!current) {
          current = prepare(snapshot, selected)
          pending.set(key, current)
        }
        current.then(
          (route) => (lookup === discovery ? route(req, res, next) : dispatch(req, res, next)),
          (error) => {
            if (pending.get(key) === current) pending.delete(key)
            next(error)
          },
        )
      })
      .catch((error) => {
        if (discovery === lookup) invalidate()
        next(error)
      })
  }
  server.middlewares.use(dispatch)
  return refresh
}

export function preview(server: PreviewServer) {
  const { config } = server
  const out = resolve(config.root, config.build.outDir)
  const site: Manifest = JSON.parse(readFileSync(join(out, manifestFile), 'utf8'))
  if (site.version !== 1 || site.base !== config.base)
    throw Error('SidePages preview base or version mismatch. Rebuild the site.')
  server.middlewares.use(
    middleware(
      () => site,
      Object.keys(config.preview.proxy ?? {}),
      out,
      async (file, _spa, status, req, res, next) => {
        if (status === 404) {
          const html = readFileSync(join(out, '404.html'))
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': html.length })
          res.end(req.method === 'HEAD' ? undefined : html)
          return
        }
        req.url = site.base + file.split('/').map(encodeURIComponent).join('/')
        next()
      },
    ),
  )
}
