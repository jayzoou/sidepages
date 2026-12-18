import { phase } from './metrics.js'
import { createHash } from 'node:crypto'
import { copyFile, link, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join, posix, resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { build, normalizePath, type ResolvedConfig, type Rollup } from 'vite'
import { expand, type Discovery, type Page } from './pages.js'
import { documentHtml, renderPage, type Adapter } from './render.js'

type Chunk = Rollup.OutputChunk
type Asset = Rollup.OutputAsset

// Create a separate module identity for each page, including shared React.lazy
// instances. Hard links reuse one compilation and the bytes on disk.
async function compile(config: ResolvedConfig, project: Discovery, temp: string) {
  const inline = config.inlineConfig
  const input: Record<string, string> = {}
  for (const [i, template] of project.templates.entries()) {
    input['page' + i] = template.source
    if (template.data) input['data' + i] = template.data
  }
  const built = await build({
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
  })
  if (Array.isArray(built) || !('output' in built)) throw Error('Expected one SSR output')
  const assets: Asset[] = []
  const chunks = new Map<string, Chunk>()
  const entries = new Map<string, Chunk>()
  const compiled = join(temp, 'compiled')
  for (const item of built.output) {
    if (item.type === 'asset') {
      assets.push(item)
      continue
    }
    const file = resolve(compiled, item.fileName)
    if (!file.startsWith(compiled + sep)) throw Error('Invalid SSR output path')
    chunks.set(item.fileName, item)
    if (item.isEntry && item.facadeModuleId) entries.set(normalizePath(item.facadeModuleId), item)
    await mkdir(dirname(file), { recursive: true })
    const tracker = posix.relative(posix.dirname(item.fileName), 'used.mjs')
    let binding = '__sidepagesUsed'
    while (item.code.includes(binding)) binding += '_'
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
    await writeFile(file, track + item.code)
  }
  return { assets, chunks, entries, compiled }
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

export async function prepareBuild(config: ResolvedConfig, discovery: Discovery, adapter: Adapter) {
  const rendered: { page: Page; markup: string; css: Set<string> }[] = []
  if (!discovery.templates.length)
    return {
      project: await expand(discovery, async () => ({})),
      finish: () => ({ html: new Map<string, string>(), assets: [] }),
    }
  const temp = await mkdtemp(join(config.root, '.sidepages-'))
  try {
    const compileStart = performance.now()
    const { assets, chunks, entries, compiled } = await compile(config, discovery, temp)
    phase('ssr', compileStart)
    const dataStart = performance.now()
    // Data runs in its own module graph. No loader or data entry goes into the client bundle.
    await writeFile(join(compiled, 'used.mjs'), 'export const used = new Set()')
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
    for (const [index, page] of project.pages.entries()) {
      const entry = entries.get(page.source)
      if (!entry) throw Error('Missing SSR entry for ' + page.source)
      const dir = join(temp, String(index))
      const linked = new Set<string>()
      async function connect(name: string) {
        const chunk = chunks.get(name)
        if (!chunk || linked.has(name)) return
        linked.add(name)
        const path = join(dir, name)
        await mkdir(dirname(path), { recursive: true })
        const origin = join(compiled, name)
        try {
          await link(origin, path)
        } catch (error) {
          if (!['EPERM', 'ENOTSUP', 'EMLINK'].includes((error as NodeJS.ErrnoException).code ?? ''))
            throw error
          await copyFile(origin, path)
        }
        for (const dep of [...chunk.imports, ...chunk.dynamicImports]) await connect(dep)
      }
      await connect(entry.fileName)
      const tracker = join(dir, 'used.mjs')
      await writeFile(tracker, 'export const used = new Set()')
      const { used }: { used: Set<string> } = await import(pathToFileURL(tracker).href)
      const markup = await renderPage(
        adapter,
        page,
        () => import(pathToFileURL(join(dir, entry.fileName)).href),
      )
      const css = new Set<string>()
      for (const name of used) {
        const meta = chunks.get(name)?.viteMetadata
        for (const file of meta?.importedAssets ?? []) retain(file)
        for (const file of meta?.importedCss ?? []) {
          css.add(file)
        }
      }
      rendered.push({ page, markup, css })
    }
    phase('render', renderStart)
    // Resolve hashed entry names and shared CSS only after Vite finishes the client graph.
    function finish(bundle: Rollup.OutputBundle, scriptFor: (source: string) => string) {
      const styles = sharedStyles(bundle, assets)
      const html = new Map<string, string>()
      const available = new Set([...Object.keys(bundle), ...byName.keys()])
      const origin = 'https://sidepages.invalid'
      for (const { page, markup, css } of rendered) {
        const links = new Set<string>()
        for (const file of css) {
          const target = styles.get(file) ?? file
          retain(target)
          links.add(config.base + target)
        }
        const hydration =
          page.payload === undefined ? undefined : { src: scriptFor(page.source), payload: page.payload }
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
        html.set(page.output, documentHtml(markup, links, page.head, { onAsset, hydration, checkAsset }))
      }
      return { html, assets: assets.filter((item) => publicAssets.has(item.fileName)) }
    }
    return { project, finish }
  } finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 4 })
  }
}
