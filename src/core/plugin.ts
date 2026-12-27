import { checkCompiler, mdxTransform } from '../integrations/mdx.js'
import { validateHead } from './data.js'
import { windowsShortPath } from './paths.js'
import { phase } from './metrics.js'
import { resolve } from 'node:path'
import { normalizePath, type Plugin, type ResolvedConfig } from 'vite'
import type { Adapter } from './render.js'
import { checkBase, type Options } from './routes.js'
import { clientModule } from './hydration.js'
import { existsSync } from 'node:fs'
import { prepareBuild, type Overlap } from './build.js'
import { manifestFile, scan } from './pages.js'
import { dev, preview, reloadModule } from './server.js'

const placeholder = 'virtual:sidepages/empty'
export function plugin(options: Options, adapter: Adapter): Plugin {
  if (!options || typeof options !== 'object' || Array.isArray(options))
    throw Error('Expected SidePages options object')
  if (options.dir !== undefined && (typeof options.dir !== 'string' || !options.dir.trim()))
    throw Error('SidePages dir must be a non-empty directory name')
  if (options.entries !== undefined && (typeof options.entries !== 'function' || options.dir !== undefined))
    throw Error('Use entries() or dir, not both')
  if (options.mdx !== undefined && typeof options.mdx !== 'boolean' && options.mdx !== 'external')
    throw Error("Expected mdx: true, false or 'external'")
  if (
    options.renderCache !== undefined &&
    (typeof options.renderCache !== 'string' || !options.renderCache.trim())
  )
    throw Error('Expected a non-empty renderCache string')
  if (options.mdxCache !== undefined && typeof options.mdxCache !== 'boolean')
    throw Error('Expected mdxCache boolean')
  if (
    options.renderBatchSize !== undefined &&
    options.renderBatchSize !== false &&
    (!Number.isSafeInteger(options.renderBatchSize) || options.renderBatchSize <= 0)
  )
    throw Error('Expected renderBatchSize: false or positive integer')
  const { indexNames, wrap, resolvePage } = options
  if (options.entries && (indexNames !== undefined || wrap !== undefined || resolvePage !== undefined))
    throw Error(
      'Use indexNames, wrap and resolvePage with dir. Explicit entries supply their own path, wrap and head.',
    )
  if (
    indexNames !== undefined &&
    (!Array.isArray(indexNames) ||
      !indexNames.length ||
      indexNames.some((name) => typeof name !== 'string' || !name.trim() || /[.\\/?#\[\]]/.test(name)))
  )
    throw Error('Expected indexNames to contain plain file stems')
  if (wrap !== undefined && (typeof wrap !== 'string' || !wrap.trim()))
    throw Error('Expected a wrap module path')
  if (resolvePage !== undefined && typeof resolvePage !== 'function')
    throw Error('Expected resolvePage callback')
  if (options.document !== undefined) validateHead(options.document, true)
  if (options.onPagesResolved !== undefined && typeof options.onPagesResolved !== 'function')
    throw Error('Expected onPagesResolved callback')
  const modules = new Map<string, string>()
  let config: ResolvedConfig
  const clients = new Map<string, string>()
  const refs = new Map<string, string>()
  let prepared: Awaited<ReturnType<typeof prepareBuild>> | undefined
  let buildMs = 0
  let clientStart = 0
  let writeStart = 0
  let expected: string[] = []
  let pending: ReturnType<typeof prepare> | undefined
  let resume: (proceed: boolean) => void
  async function prepare(overlap?: Overlap) {
    const start = performance.now()
    modules.clear()
    const discovery = await scan(config, options, adapter.extensions, modules)
    phase('scan', start)
    const output = await prepareBuild(config, discovery, adapter, overlap)
    buildMs = performance.now() - start
    return output
  }
  const active = options.hydrate === true || (Array.isArray(options.hydrate) && options.hydrate.length > 0)
  const isolated = new Set<string>()
  function register(source: string) {
    const id = 'virtual:sidepages/hydrate-' + clients.size + '.js'
    clients.set(id, source)
    return id
  }
  let previewOnly = false
  let refresh: ReturnType<typeof dev> | undefined
  let compileMdx: ReturnType<typeof mdxTransform> | undefined
  const pure = options.mode === 'static'
  return {
    name: 'sidepages',
    enforce: 'post',
    apply: (_, env) => !env.isSsrBuild,
    applyToEnvironment: (env) =>
      env.name === 'client' || (env.name === 'ssr' && env.config.command === 'serve'),
    config(user, env) {
      previewOnly = !!env.isPreview
      if (user.base !== undefined) checkBase(user.base)
      if (
        env.command === 'build' &&
        (user.build?.lib ||
          user.build?.watch ||
          user.build?.rolldownOptions?.input ||
          user.build?.rollupOptions?.input)
      )
        throw Error('SidePages expects the default Vite application entry')
      return {
        appType: 'mpa',
        ...(active &&
          env.command === 'serve' &&
          !env.isPreview && {
            optimizeDeps: {
              // MDX imports are invisible to Vite's HTML scan. A late Vue JSX
              // runtime splits the prebundle and forces all open tabs to reload.
              include:
                options.mdx && adapter.runtime === 'vue'
                  ? [...adapter.clientDeps, 'vue/jsx-runtime', 'vue/jsx-dev-runtime']
                  : adapter.clientDeps,
            },
          }),
        ...(pure && env.command === 'build' && { build: { rolldownOptions: { input: placeholder } } }),
      }
    },
    configResolved(resolved) {
      if (
        process.platform === 'win32' &&
        [process.cwd(), resolved.root, resolved.configFile].some((file) => file && windowsShortPath(file))
      ) {
        resolved.logger.warnOnce(
          '[sidepages] Windows 8.3 short path detected. Vite may serve a blank SPA or bundle duplicate React copies even when the build succeeds. ' +
            'Restart Node from the full directory name, use full paths for Vite root and config, then rebuild and check the SPA in preview. ' +
            'Find the full working directory with node -p "require(\'node:fs\').realpathSync.native(process.cwd())"',
        )
      }
      if (options.mdx === true && !previewOnly) {
        checkCompiler(resolved)
        compileMdx = mdxTransform(adapter.runtime, resolved, 'client', options.mdxCache)
      }
      config = resolved
    },
    configureServer(server) {
      const urls = new Map<string, string>()
      refresh = dev(server, options, adapter, modules, (source) => {
        if (!urls.has(source)) urls.set(source, config.base + '@id/' + register(source))
        return urls.get(source)!
      })
    },
    hotUpdate({ type, file }) {
      if (this.environment.name === 'client') refresh?.(file, type === 'update')
    },
    // Vite skips hotUpdate in these modes. Run after the other watch hooks,
    // then yield so Vite has invalidated its SSR modules before rediscovery.
    watchChange: {
      order: 'post',
      sequential: true,
      handler(file, { event }) {
        if (
          refresh &&
          this.environment.name === 'client' &&
          (config.server.hmr === false || config.experimental.bundledDev)
        )
          setImmediate(() => refresh?.(file, event === 'update'))
      },
    },
    configurePreviewServer(server) {
      preview(server)
    },
    transform: {
      order: 'pre',
      async handler(code, id, context) {
        if (compileMdx && id.endsWith('.mdx')) return compileMdx.transform(code, id)
        if (
          !context?.ssr &&
          /\.data\.ts(?:\?|$)/.test(id) &&
          !options.entries &&
          normalizePath(id).startsWith(
            normalizePath(resolve(config.root, options.dir ?? 'src/static-pages')) + '/',
          )
        )
          this.error('Build-only data module imported into the client: ' + id)
      },
    },
    async buildEnd(error) {
      if (config.command !== 'build') return
      await compileMdx?.finish(error)
      // Overlap only cached static directory rebuilds. The first build has
      // no previous output to clear. Keep custom discovery at its usual hook.
      if (
        !error &&
        pure &&
        !active &&
        adapter.runtime === 'vue' &&
        options.renderCache &&
        !options.mdx &&
        options.renderBatchSize !== false &&
        config.configFile &&
        !config.inlineConfig.plugins?.length &&
        !options.entries &&
        !options.resolvePage &&
        config.build.write &&
        config.build.emptyOutDir !== false &&
        existsSync(resolve(config.root, config.build.outDir, manifestFile))
      ) {
        let sent!: () => void
        const launched = new Promise<void>((resolve) => {
          sent = resolve
        })
        const output = new Promise<boolean>((resolve) => {
          resume = resolve
        })
        pending = prepare({ sent, output })
        // Observe early failures here. generateBundle awaits the same task.
        await Promise.race([launched, pending])
      }
    },
    async closeBundle() {
      if (pending) {
        resume(false)
        await pending.catch(() => {})
        pending = undefined
      }
    },
    async buildStart() {
      clientStart = performance.now()
      if (config.command !== 'build' || !active) return
      refs.clear()
      clients.clear()
      isolated.clear()
      // Enumerate once before Vite seals its inputs. Only selected templates become entries.
      prepared = await prepare()
      for (const { id: source, payload } of prepared.project.pages) {
        if (payload === undefined || refs.has(source)) continue
        const name = 'sidepages-' + refs.size
        refs.set(source, this.emitFile({ type: 'chunk', id: register(source), name }))
      }
    },
    resolveId: {
      order: 'pre',
      ...(!active || pure || !adapter.isolateModule ? { filter: { id: /^virtual:sidepages\// } } : {}),
      async handler(id, importer, options) {
        if (id === reloadModule && config.command === 'serve') return '\0' + id
        if (modules.has(id) || clients.has(id) || id === placeholder) return '\0' + id
        const isolate = adapter.isolateModule
        if (
          !isolate ||
          !importer ||
          config.command !== 'build' ||
          !(isolated.has(importer) || modules.has(importer.slice(1)) || clients.has(importer.slice(1)))
        )
          return
        const resolved = await this.resolve(id, importer, { ...options, skipSelf: true })
        if (!resolved || resolved.external) return resolved
        const tagged = isolate(resolved.id)
        if (!tagged) return resolved
        isolated.add(tagged)
        return { ...resolved, id: tagged }
      },
    },
    load(id) {
      if (id === '\0' + reloadModule && config.command === 'serve')
        return "if (import.meta.hot) import.meta.hot.on('sidepages:reload', () => location.reload())"
      if (id.startsWith('\0') && modules.has(id.slice(1))) return modules.get(id.slice(1))
      const source = clients.get(id.startsWith('\0') ? id.slice(1) : id)
      if (source) return clientModule(adapter, source, config.command === 'serve')
      if (id === '\0' + placeholder) return 'export {}'
    },
    writeBundle(_, bundle) {
      for (const file of expected)
        if (!Object.hasOwn(bundle, file)) this.error('Missing deployment file: ' + file)
      phase('write', writeStart)
    },
    async generateBundle(_, bundle) {
      phase('client', clientStart + (prepared ? buildMs : 0))
      if (pending) resume(true)
      const { project, finish } = prepared ?? (await (pending ?? prepare()))
      pending = undefined
      const start = performance.now()
      const output = finish(bundle, (source) => config.base + this.getFileName(refs.get(source)!))
      const { site, pages, publicFiles } = project
      if (site.spa && refs.size && !config.build.cssCodeSplit) {
        const targets = pages.filter((p) => p.payload !== undefined)
        config.logger.warn(
          '[sidepages] build.cssCodeSplit: false can merge styles from hydrated pages (' +
            targets
              .slice(0, 3)
              .map((p) => p.path)
              .join(', ') +
            (targets.length > 3 ? ', …' : '') +
            ') into the SPA. Enable CSS splitting or scope page styles.',
        )
      }
      const reserved = pages.find((p) => p.path.startsWith('/assets/'))
      if (reserved)
        config.logger.warn(
          '[sidepages] ' +
            reserved.path +
            ' uses the /assets/ directory. Hosts may serve only files here. Move the page outside /assets/.',
        )
      if (pure && !pages.length)
        this.error(
          options.entries
            ? 'No static pages returned by entries()'
            : 'No static pages in ' + resolve(config.root, options.dir ?? 'src/static-pages'),
        )
      if (pure) {
        for (const item of Object.values(bundle)) {
          if (item.type === 'chunk' && item.facadeModuleId === '\0' + placeholder) {
            delete bundle[item.fileName]
            delete bundle[item.fileName + '.map']
          }
        }
      } else if (site.spa && site.spa.fallback !== 'index.html') {
        const spa = bundle['index.html']
        if (spa?.type !== 'asset') this.error('Missing SPA index.html')
        if (bundle[site.spa.fallback]) this.error('SPA fallback conflict: ' + site.spa.fallback)
        delete bundle['index.html']
        this.emitFile({ type: 'asset', fileName: site.spa.fallback, source: spa.source })
      }
      for (const { fileName, source } of output.assets) {
        const existing = bundle[fileName]
        if (publicFiles.has(fileName.normalize('NFC').toLowerCase()))
          this.error('Output conflict with public/' + fileName)
        if (!existing) this.emitFile({ type: 'asset', fileName, source })
        else if (existing.type !== 'asset' || !Buffer.from(existing.source).equals(Buffer.from(source)))
          this.error('Shared asset conflict: ' + fileName)
      }
      for (const [fileName, source] of output.html) {
        if (bundle[fileName]) this.error('Static page conflict: ' + fileName)
        this.emitFile({ type: 'asset', fileName, source })
      }
      if (bundle[manifestFile]) this.error('Output conflict: ' + manifestFile)
      this.emitFile({ type: 'asset', fileName: manifestFile, source: JSON.stringify(site, null, 2) })
      expected = [
        manifestFile,
        ...output.html.keys(),
        ...(site.spa ? [site.spa.fallback] : []),
        ...output.assets.map((a) => a.fileName),
      ]
      if (options.onPagesResolved) await options.onPagesResolved(output.report)
      prepared = undefined
      phase('assemble', start)
      writeStart = performance.now()
      config.logger.info(
        '[sidepages] ' +
          pages.length +
          ' pages in ' +
          Math.round(buildMs + performance.now() - start) +
          ' ms · SPA ' +
          (site.spa?.fallback ?? 'off'),
      )
    },
  }
}
