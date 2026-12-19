import { fork } from 'node:child_process'
import { channel } from 'node:diagnostics_channel'
import { availableParallelism } from 'node:os'
import { deserialize, serialize } from 'node:v8'
import { buildCache } from '../integrations/cache.js'
import { checkCompiler, mdxTransform } from '../integrations/mdx.js'
import { entryPlugin, type ResolvedPage } from './entries.js'
import { phase } from './metrics.js'
import { createHash } from 'node:crypto'
import { readFile, copyFile, link, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { renderBatch, isolatedBatch, type Job } from './batch.js'
import { types } from 'node:util'
import Module from 'node:module'
import { inside } from './paths.js'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, normalizePath, type ResolvedConfig, type Rollup, type InlineConfig, type Plugin } from 'vite'
import { expand, type Discovery, type Page } from './pages.js'
import { documentHtml, type Adapter } from './render.js'

// Avoid retaining Rolldown's outputs and generated module code while rendering.
type Chunk = Pick<Rollup.OutputChunk, 'fileName' | 'imports' | 'dynamicImports'> & {
  viteMetadata?: { importedAssets: Set<string>; importedCss: Set<string> }
}
type Asset = Pick<Rollup.OutputAsset, 'fileName' | 'source' | 'viteMetadata'>
const digest = (text: string) => createHash('sha256').update(text).digest('hex')
type Input = { config: InlineConfig; modules: Discovery['modules']; cached: boolean }

// Stable private names keep a lazy leaf edit out of its importers' code.
// Content hashes still cover every chunk evaluated by the page.
export async function bundle({ config, modules, cached }: Input, plugin: Plugin = entryPlugin(modules)) {
  const output = config.build!.rolldownOptions!.output!
  if (cached && !Array.isArray(output))
    output.chunkFileNames = (chunk) =>
      'chunks/' + digest(JSON.stringify([chunk.facadeModuleId, chunk.moduleIds])).slice(0, 24) + '.mjs'
  const built = await build({ ...config, plugins: [...(config.plugins ?? []), plugin] })
  if (Array.isArray(built) || !('output' in built)) throw Error('Expected one SSR output')
  const assets: Asset[] = []
  const outputs: (Chunk & { code: string; entry: string | null })[] = []
  for (const item of built.output) {
    const { fileName } = item
    const viteMetadata = item.viteMetadata && {
      importedAssets: item.viteMetadata.importedAssets,
      importedCss: item.type === 'chunk' ? item.viteMetadata.importedCss : new Set<string>(),
    }
    if (item.type === 'asset') assets.push({ fileName, viteMetadata, source: item.source })
    else
      outputs.push({
        fileName,
        viteMetadata,
        code: item.code,
        imports: item.imports,
        dynamicImports: item.dynamicImports,
        entry: item.isEntry ? item.facadeModuleId : null,
      })
  }
  return { assets, outputs }
}

// A large IPC message needs the main event loop to drain. Complete the
// handoff before Vite synchronously prepares the previous output directory.
export interface Overlap {
  sent: () => void
  output: Promise<boolean>
}

// Wait for exit, including on failure, before rendering or cleaning temp files.
async function isolated(input: Input, overlap?: Overlap) {
  const child = fork(new URL('./compiler.js', import.meta.url), [], {
    serialization: 'advanced',
    // Reduce transient compiler heap growth without setting a hard heap limit.
    execArgv: [
      '--heap-growing-percent=25',
      ...process.execArgv.filter((a) => !a.startsWith('--input-type=')),
    ],
  })
  await new Promise<void>((resolve, reject) => {
    let failure: Error | undefined
    child.on('error', (error) => {
      failure = error
      child.kill()
    })
    child.on('message', (message) => {
      if (message instanceof Error) failure = message
    })
    child.once('close', (code) => {
      if (failure || code !== 0) reject(failure ?? Error('SidePages compiler exited: ' + code))
      else resolve()
    })
    child.send(input, (error) => {
      if (error) {
        failure = error
        child.kill()
      } else overlap?.sent()
    })
  })
  // Do not hold both heaps and multiple IPC copies of module code at once.
  const bytes = await readFile(join(input.config.build!.outDir!, 'output.bin'))
  return deserialize(bytes) as Awaited<ReturnType<typeof bundle>>
}

// Includes lazy imports for invalidation and link fallback, even when a
// particular render did not take that branch. A Set terminates cycles.
function graph(entry: string, chunks: Map<string, Chunk>) {
  const names = new Set([entry])
  for (const name of names) {
    const chunk = chunks.get(name)!
    for (const dep of [...chunk.imports, ...chunk.dynamicImports]) if (chunks.has(dep)) names.add(dep)
  }
  return names
}

async function compile(
  config: ResolvedConfig,
  project: Discovery,
  temp: string,
  adapter: Adapter,
  overlap?: Overlap,
) {
  const cache = project.options.renderCache ? buildCache(config, adapter.runtime, 'render') : undefined
  const hashes = new Map<string, string>()
  const inline = config.inlineConfig
  const input: Record<string, string> = {}
  for (const [i, template] of project.templates.entries()) {
    const id = template.id ?? template.source
    const key = cache ? digest(id).slice(0, 24) : i
    input['page' + key] = id
    if (template.data) input['data' + key] = template.data
  }
  const entriesPlugin = entryPlugin(project.modules)
  if (project.options.mdx === true) {
    const mdx = mdxTransform(adapter.runtime, config, 'ssr', project.options.mdxCache)
    entriesPlugin.configResolved = checkCompiler
    entriesPlugin.buildEnd = mdx.finish
    entriesPlugin.transform = {
      order: 'pre',
      filter: { id: /\.mdx$/ },
      handler: mdx.transform,
    }
  }
  const ssr: InlineConfig = {
    ...inline,
    configFile: config.configFile || false,
    root: config.root,
    base: config.base,
    mode: config.mode,
    logLevel: 'warn',
    build: {
      ...inline.build,
      ssr: true,
      ssrEmitAssets: true,
      emitAssets: true,
      write: false,
      outDir: temp,
      emptyOutDir: false,
      copyPublicDir: false,
      sourcemap: false,
      manifest: false,
      ssrManifest: false,
      minify: false,
      cssCodeSplit: true,
      cssMinify: config.build.cssMinify,
      rolldownOptions: {
        input,
        output: { format: 'es', entryFileNames: '[name].mjs', chunkFileNames: 'chunks/[name]-[hash].mjs' },
      },
    },
  }
  const request = { config: ssr, modules: project.modules, cached: !!cache }
  // Only a file config can reconstruct the original Vite plugin chain.
  const separate =
    adapter.runtime === 'vue' &&
    project.templates.length >= 2500 &&
    !project.options.mdx &&
    project.options.renderBatchSize !== false &&
    !!config.configFile &&
    !inline.plugins?.length &&
    portable({ ...ssr, worker: { ...inline.worker } })
  channel('sidepages:compiler').publish({ isolated: separate, overlap: separate && !!overlap })
  const early = separate ? await isolated(request, overlap) : undefined
  if (overlap) {
    if (!separate) overlap.sent()
    // Do not run loaders, emit files or publish a render cache on client failure.
    if (!(await overlap.output)) throw Error('Client build cancelled')
  }
  const { assets, outputs } = early ?? (await bundle(request, entriesPlugin))
  const chunks = new Map<string, Chunk>()
  const entries = new Map<string, Chunk>()
  const compiled = join(temp, 'compiled')
  for (const item of outputs) {
    const file = resolve(compiled, item.fileName)
    if (!inside(compiled, file)) throw Error('Invalid SSR output path')
    if (cache) hashes.set(item.fileName, digest(item.code))
    const { fileName, imports, dynamicImports, viteMetadata } = item
    const chunk = { fileName, imports, dynamicImports, viteMetadata }
    chunks.set(fileName, chunk)
    if (item.entry) entries.set(normalizePath(item.entry).replace(/^\0/, ''), chunk)
  }
  const connected = new Set<string>()
  let dynamic = false,
    styles = 0
  const dirs = new Set([compiled])
  for (const chunk of chunks.values()) {
    dirs.add(dirname(join(compiled, chunk.fileName)))
    if (chunk.dynamicImports.some((dep) => chunks.has(dep))) dynamic = true
    if (chunk.viteMetadata?.importedCss.size) styles++
    for (const dep of [...chunk.imports, ...chunk.dynamicImports]) {
      if (!chunks.has(dep)) continue
      connected.add(chunk.fileName)
      connected.add(dep)
    }
  }
  // Static imports are unconditional. Preserve actual evaluation order when
  // multiple chunks contribute CSS, and observe lazy imports at runtime.
  const trackUsage = dynamic || styles > 1
  for (const dir of dirs) await mkdir(dir, { recursive: true })
  if (trackUsage && connected.size)
    await writeFile(join(compiled, 'used.mjs'), 'export const used = new Set()')
  async function writeChunk(item: (typeof outputs)[number]) {
    const file = join(compiled, item.fileName)
    const code = item.code
    if (!trackUsage || !connected.has(item.fileName)) return writeFile(file, code)
    const tracker = posix.relative(posix.dirname(item.fileName), 'used.mjs')
    let binding = '__sidepagesUsed'
    while (code.includes(binding)) binding += '_'
    const track =
      'import {used as ' +
      binding +
      '} from "./' +
      tracker +
      '";\n' +
      binding +
      '.add(' +
      JSON.stringify(item.fileName) +
      ');\n'
    await writeFile(file, track + code)
  }

  async function emit(needed?: Set<string>) {
    const files = needed ? outputs.filter((item) => needed.has(item.fileName)) : outputs
    for (let i = 0; i < files.length; i += 32) {
      const batch = await Promise.allSettled(files.slice(i, i + 32).map(writeChunk))
      for (const result of batch) if (result.status === 'rejected') throw result.reason
    }
    outputs.length = 0
  }
  // A project without loaders can defer disk IO until the cache misses are known.
  const loaders = project.templates.some((t) => t.data)
  if (!cache || loaders) await emit()
  return { assets, chunks, entries, compiled, connected, trackUsage, cache, hashes, emit, loaders }
}

// Node 22.12–22.14 have no synchronous resolution hooks. Isolate connected
// graphs with hard links on those runtimes, including lazy chunks and tracker.
async function linkGraph(compiled: string, dir: string, names: Set<string>) {
  const dirs = new Set<string>()
  for (const name of names) {
    const path = join(dir, name)
    const folder = dirname(path)
    if (!dirs.has(folder)) {
      await mkdir(folder, { recursive: true })
      dirs.add(folder)
    }
    const origin = join(compiled, name)
    try {
      await link(origin, path)
    } catch (error) {
      if (!['EPERM', 'ENOTSUP', 'EMLINK'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
      await copyFile(origin, path)
    }
  }
}

// Only reuse identical CSS in the same directory: relative url() references
// must still resolve against the original asset directory.
function sharedStyles(bundle: Rollup.OutputBundle, assets: Asset[]) {
  const styles = new Map<string, string>()
  const aliases = new Map<string, string>()
  const client = Object.values(bundle).filter((item) => item.type === 'asset')
  for (const item of [...client, ...assets]) {
    if (!item.fileName.endsWith('.css')) continue
    const key = posix.dirname(item.fileName) + ':' + createHash('sha256').update(item.source).digest('hex')
    const existing = styles.get(key)
    if (existing && existing !== item.fileName && !bundle[item.fileName]) aliases.set(item.fileName, existing)
    else styles.set(key, item.fileName)
  }
  return aliases
}

// Stay on the main thread for loader props whose semantics structured cloning
// would change. Inspect descriptors without invoking getters or proxy traps.
function portable(value: unknown, seen = new Set<object>()): boolean {
  if (value === null || typeof value !== 'object')
    return typeof value !== 'function' && typeof value !== 'symbol'
  if (types.isProxy(value)) return false
  if (seen.has(value)) return true
  seen.add(value)
  const array = Array.isArray(value)
  if (
    Object.getPrototypeOf(value) !== (array ? Array.prototype : Object.prototype) ||
    !Object.isExtensible(value)
  )
    return false
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === 'symbol') return false
    const desc = Object.getOwnPropertyDescriptor(value, key)!
    if (array && key === 'length' && desc.writable) continue
    if (!desc.enumerable || !desc.writable || !desc.configurable || !portable(desc.value, seen)) return false
  }
  return true
}

export async function prepareBuild(
  config: ResolvedConfig,
  discovery: Discovery,
  adapter: Adapter,
  overlap?: Overlap,
) {
  const rendered: { page: Page; markup: string; css: Set<string> }[] = []
  if (!discovery.templates.length)
    return {
      project: await expand(discovery, async () => ({})),
      finish: () => ({ html: new Map<string, string>(), assets: [], report: [] }),
    }
  const temp = await mkdtemp(join(await realpath(config.root), '.sidepages-'))
  try {
    const compileStart = performance.now()
    const { assets, chunks, entries, compiled, connected, trackUsage, cache, hashes, emit, loaders } =
      await compile(config, discovery, temp, adapter, overlap)
    phase('ssr', compileStart)
    const dataStart = performance.now()
    // Data runs in its own module graph. No loader or data entry goes into the client bundle.
    const project = await expand(discovery, async (file) => {
      const entry = entries.get(file)
      if (!entry) throw Error('Missing SSR data entry for ' + file)
      return import(pathToFileURL(join(compiled, entry.fileName)).href)
    })
    phase('data', dataStart)
    const renderStart = performance.now()
    const publicAssets = new Set<string>()
    const byName = new Map(assets.map((asset) => [asset.fileName, asset]))
    function retain(name: string) {
      if (publicAssets.has(name)) return
      publicAssets.add(name)
      for (const dep of byName.get(name)?.viteMetadata?.importedAssets ?? []) retain(dep)
    }
    // Data modules may import both private inputs and published images.
    // Only keep generated asset URLs that actually reached a document.
    const urls = new Map(assets.map((a) => [config.base + a.fileName, a.fileName]))
    function onAsset(url: string) {
      const raw = url.split(/[?#]/, 1)[0]!
      const file = urls.get(raw)
      if (file) retain(file)
    }
    const { pages } = project
    const { renderBatchSize, renderCache } = discovery.options
    const pending: number[] = []
    const keys: string[] = []
    const needed = new Set<string>()
    // A new lazy edge elsewhere must not invalidate this page. Recheck order
    // only if more than one of its evaluated chunks now contributes styles.
    const signature = (used: string[]) =>
      digest(
        JSON.stringify([
          used.filter((name) => chunks.get(name)?.viteMetadata?.importedCss.size).length > 1,
          used.map((name) => [name, hashes.get(name)]),
        ]),
      )
    function record(index: number, markup: string, used: string[]) {
      const page = pages[index]!
      const css = new Set<string>()
      for (const name of used) {
        const meta = chunks.get(name)?.viteMetadata
        for (const file of meta?.importedAssets ?? []) retain(file)
        for (const file of meta?.importedCss ?? []) css.add(file)
      }
      rendered[index] = { page, markup, css }
    }
    const checkProps = cache || (renderBatchSize ?? pages.length >= 2500)
    let cloneable = true
    for (const [i, page] of pages.entries()) {
      const entry = entries.get(page.id)?.fileName
      if (!entry) throw Error('Missing SSR entry for ' + page.source)
      const safe = !checkProps || portable(page.props)
      if (!safe) cloneable = false
      if (cache) {
        if (safe) {
          // V8 serialization also distinguishes aliases, undefined, and -0.
          const key = cache.key(
            entry,
            serialize([
              renderCache,
              config.base,
              page.path,
              page.source,
              page.payload !== undefined,
              page.props,
            ]).toString('base64'),
          )
          keys[i] = key
          const hit = cache.get(key, signature)
          if (hit) {
            record(i, hit.code, hit.used!)
            continue
          }
        }
        if (!loaders) for (const name of graph(entry, chunks)) needed.add(name)
      }
      pending.push(i)
    }
    if (cache && !loaders) await emit(needed)
    const defaultSize = connected.size ? 1250 : discovery.templates.length < pages.length ? 5000 : 2500
    const size = renderBatchSize ?? (pending.length >= Math.max(defaultSize, 2500) ? defaultSize : false)
    const useWorkers = size && cloneable
    const step = useWorkers ? size : Math.max(1, pending.length)
    const parallel = useWorkers && renderBatchSize === undefined && !loaders && availableParallelism() >= 4
    async function run(start: number) {
      const indices = pending.slice(start, start + step)
      const jobs: Job[] = []
      for (const i of indices) {
        const page = pages[i]!
        const entry = entries.get(page.id)!.fileName
        const linked = connected.has(entry)
        const tracked = trackUsage && linked
        const dir = !Module.registerHooks && linked ? join(temp, String(i)) : undefined
        if (dir) {
          const names = graph(entry, chunks)
          if (tracked) names.add('used.mjs')
          await linkGraph(compiled, dir, names)
        }
        jobs.push({
          path: page.path,
          source: page.source,
          props: page.props,
          payload: page.payload,
          entry,
          dir,
          tracked,
        })
      }
      const data = { compiled, connected: connected.size > 0, jobs, runtime: adapter.runtime }
      const results = useWorkers ? await isolatedBatch(data) : await renderBatch(data, adapter)
      for (const [offset, result] of results.entries()) {
        const i = indices[offset]!
        const job = jobs[offset]!
        const used = job.tracked ? result.used : [...graph(job.entry, chunks)]
        const key = keys[i]
        if (cache && key) cache.put(key, { code: result.markup, used, signature: signature(used) })
        record(i, result.markup, used)
      }
    }
    // Wait for both workers before cleaning up, and report in page order.
    for (let start = 0; start < pending.length; start += parallel ? step * 2 : step) {
      const batch = [run(start)]
      if (parallel && start + step < pending.length) batch.push(run(start + step))
      for (const result of await Promise.allSettled(batch))
        if (result.status === 'rejected') throw result.reason
    }
    hashes.clear()
    await cache?.finish()
    chunks.clear()
    entries.clear()
    connected.clear()
    phase('render', renderStart)
    // Resolve hashed entry names and shared CSS only after Vite finishes the client graph.
    function finish(bundle: Rollup.OutputBundle, scriptFor: (source: string) => string) {
      const styles = sharedStyles(bundle, assets)
      const html = new Map<string, string>()
      const available = new Set([...Object.keys(bundle), ...byName.keys()])
      const origin = 'https://sidepages.invalid'
      const report: ResolvedPage[] = []
      const sourceChunks = new Map<string, string[]>()
      if (discovery.options.onPagesResolved)
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk') continue
          for (const id of chunk.moduleIds) {
            const source = normalizePath(id.split('?')[0]!)
            const files = sourceChunks.get(source) ?? []
            if (!files.includes(chunk.fileName)) files.push(chunk.fileName)
            sourceChunks.set(source, files)
          }
        }
      for (const { page, markup, css } of rendered) {
        const links = new Set<string>()
        for (const file of css) {
          const target = styles.get(file) ?? file
          retain(target)
          links.add(config.base + target)
        }
        const hydration =
          page.payload === undefined ? undefined : { src: scriptFor(page.id), payload: page.payload }
        function checkAsset(value: string) {
          const url = new URL(value, origin + config.base + page.path.slice(1))
          if (url.origin !== origin || !url.pathname.startsWith(config.base)) return
          const file = decodeURIComponent(url.pathname.slice(config.base.length)).normalize('NFC')
          if (!available.has(file) && !project.publicPaths.has(file))
            throw Error('Missing asset ' + value + ' for ' + page.path + ' (' + page.source + ')')
          retain(file)
        }
        for (const url of links) checkAsset(url)
        if (hydration) checkAsset(hydration.src)
        if (discovery.options.onPagesResolved) {
          const entry = hydration?.src.slice(config.base.length) ?? null
          const chunk = entry ? bundle[entry] : undefined
          const reachable = new Set<string>()
          function collect(name: string) {
            if (reachable.has(name)) return
            reachable.add(name)
            const asset = bundle[name]
            if (asset?.type === 'chunk') asset.imports.forEach(collect)
          }
          if (entry) collect(entry)
          report.push({
            path: page.path,
            source: normalizePath(relative(config.root, page.source)),
            output: page.output,
            entry,
            imports: chunk?.type === 'chunk' ? [...chunk.imports] : [],
            chunks: (sourceChunks.get(page.source) ?? []).filter((f) => reachable.has(f)),
            css: [...links].map((link) => link.slice(config.base.length)),
          })
        }
        html.set(
          page.output,
          documentHtml(markup, links, page.head, {
            onAsset,
            hydration,
            checkAsset,
            document: discovery.options.document,
            warn: (message) => config.logger.warn('[sidepages] ' + page.path + ': ' + message),
          }),
        )
      }
      rendered.length = 0
      return { html, report, assets: assets.filter((item) => publicAssets.has(item.fileName)) }
    }
    return { project, finish }
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 4 })
  }
}
