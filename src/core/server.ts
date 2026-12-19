import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  normalizePath,
  type Connect,
  type ViteDevServer,
  type PreviewServer,
  type EnvironmentModuleNode,
} from 'vite'
import { isAsset, requestPath, pageUrl, match, type Manifest, type Options } from './routes.js'
import { expand, manifestFile, scan, type Discovery } from './pages.js'
import { renderPage } from './batch.js'
import { documentHtml, type Adapter } from './render.js'

function proxied(proxy: string[], url: string) {
  return proxy.some((key) => (key.startsWith('^') ? new RegExp(key).test(url) : url.startsWith(key)))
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
        if (/\.[^/]+$/.test(path) || path.startsWith('assets/') || !manifest.notFound) return next()
        return void serve(manifest.notFound, false, 404, req, res, next).catch(next)
      }
      if (result.kind === 'static' || result.kind === 'spa')
        void serve(result.file, result.kind === 'spa', 200, req, res, next).catch(next)
    } catch (error) {
      next(error as Error)
    }
  }
}

function styles(server: ViteDevServer, source: string) {
  const seen = new Set<EnvironmentModuleNode>()
  const links = new Set<string>()
  function visit(node?: EnvironmentModuleNode) {
    if (!node || seen.has(node)) return
    seen.add(node)
    for (const dep of node.importedModules) visit(dep)
    if (/\.(css|scss|sass|less|styl|pcss)(\?|$)/.test(node.url) && !/[?&](inline|url|raw)\b/.test(node.url))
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
  const discover = () => scan(config, options, adapter.extensions, modules)
  const dir = normalizePath(resolve(config.root, options.dir ?? 'src/static-pages')) + '/'
  const load = (file: string) => server.ssrLoadModule('/' + file.slice(normalizePath(config.root).length + 1))
  const proxy = Object.keys(config.server.proxy ?? {})
  let discovery: Promise<Discovery> | undefined
  // Share in-flight enumeration only among requests for the same candidate templates.
  const pending = new Map<string, Promise<Connect.NextHandleFunction>>()
  function invalidate() {
    discovery = undefined
    pending.clear()
    dependencies.clear()
  }
  const dependencies = new Set<string>()
  if (!options.entries) server.watcher.add(dir)
  const ignored = [config.cacheDir, config.build.outDir, 'node_modules'].map(
    (folder) => normalizePath(resolve(config.root, folder)) + '/',
  )
  server.watcher.on('all', (event, file) => {
    const path = normalizePath(file)
    if (options.entries) {
      // Vite handles content edits. Only membership changes need a new route table.
      if (
        (event !== 'add' && event !== 'unlink') ||
        !path.startsWith(config.root + '/') ||
        path.startsWith(config.root + '/.sidepages-') ||
        ignored.some((prefix) => path.startsWith(prefix))
      )
        return
    } else if (!path.startsWith(dir) && !dependencies.has(path)) return
    if (event === 'add' || event === 'unlink' || event === 'change') {
      invalidate()
      server.ws.send({ type: 'full-reload', path: '*' })
    }
  })
  async function importData(file: string) {
    const mod = await load(file)
    const seen = new Set<EnvironmentModuleNode>()
    function track(node?: EnvironmentModuleNode) {
      if (!node || seen.has(node)) return
      seen.add(node)
      if (node.file) dependencies.add(normalizePath(node.file))
      for (const dep of node.importedModules) track(dep)
    }
    track(server.environments.ssr.moduleGraph.getModuleById(file))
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
        const markup = await renderPage(adapter, page, () =>
          page.id === page.source ? load(page.source) : server.ssrLoadModule(page.id),
        )
        const html = documentHtml(
          markup,
          styles(server, page.id === page.source ? page.source : '\0' + page.id),
          page.head,
          {
            document: options.document,
            warn: (message) => config.logger.warn('[sidepages] ' + page.path + ': ' + message),
            devClient: config.base + '@vite/client',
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
      path = requestPath(config.base, url, req.method)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!path || (isAsset(path) && !path.endsWith('/index.html'))) return next()
    const lookup = (discovery ??= discover())
    void lookup
      .then((snapshot) => {
        if (lookup !== discovery) return dispatch(req, res, next)
        const canonical = pageUrl(path)
        const parts = canonical === '/' ? [] : canonical.slice(1, -1).split('/').map(decodeURIComponent)
        const selected = options.entries
          ? snapshot.templates
          : snapshot.templates.filter(
              (t) =>
                !t.error &&
                t.parts.length === parts.length &&
                t.parts.every((p, i) => p.startsWith('[') || p === parts[i]),
            )
        // Key by template, never by arbitrary SPA paths. An unrelated CMS failure
        // cannot block the Vite client, proxy or routes in another namespace.
        const key = options.entries ? 'explicit' : selected.map((t) => t.source).join('\0')
        let current = pending.get(key)
        if (!current) {
          current = prepare(snapshot, selected)
          pending.set(key, current)
        }
        current.then(
          (route) => route(req, res, next),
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
