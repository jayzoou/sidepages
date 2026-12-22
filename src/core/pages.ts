import { inside } from './paths.js'
import { entryFactory, explicitTemplates, type Modules, type PageEntry } from './entries.js'
import { serializeProps } from './hydration.js'
import { validateHead, loadData, parameters, type Template, type ImportData, type PageData } from './data.js'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { normalizePath, type ResolvedConfig } from 'vite'
import { plan, segment, type Options } from './routes.js'

export const manifestFile = 'sidepages.json'
export interface Page extends Required<PageData> {
  id: string
  source: string
  payload?: string
  output: string
  path: string
}
export async function scan(
  config: ResolvedConfig,
  options: Options,
  extensions: string[],
  modules: Modules,
  entries?: readonly PageEntry[],
) {
  if (options.entries) {
    const rows = entries ?? (await options.entries())
    const templates = explicitTemplates(config.root, rows, modules)
    const paths = config.command === 'serve' ? new Set(rows.map((row) => row.path)) : undefined
    return { templates, config, options, modules, paths }
  }
  const create = entryFactory(config.root, modules)
  if (options.mdx) extensions = [...extensions, '.mdx']
  let skipped: string | undefined
  const dir = resolve(config.root, options.dir ?? 'src/static-pages')
  if (!inside(config.root, dir)) throw Error('Page directory must be inside the Vite root: ' + dir)
  const templates: Template[] = []
  // Record the directory before reading it, including a not-yet-created root.
  // Only a document miss needs to check the directories along its URL.
  const folders: ((parts: string[]) => boolean)[] = []
  function visit(folder: string, dirs: string[]) {
    if (config.command === 'serve') {
      const modified = () => statSync(folder, { bigint: true, throwIfNoEntry: false })?.mtimeNs
      const initial = modified()
      folders.push(
        (parts) =>
          dirs.length <= parts.length &&
          dirs.every((part, i) => part.startsWith('[') || part === parts[i]) &&
          initial !== modified(),
      )
      if (initial === undefined) return
    }
    for (const file of readdirSync(folder, { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      if (/^[._]/.test(file.name)) continue
      const source = normalizePath(join(folder, file.name))
      if (file.isDirectory()) {
        visit(source, [...dirs, segment(file.name)])
        continue
      }
      const ext = extensions.find((x) => file.name.endsWith(x))
      if (!file.isFile()) continue
      if (!ext || /\.(?:test|spec|data)\.[^.]+$/.test(file.name)) {
        skipped ??= normalizePath(relative(config.root, source))
        continue
      }
      const stem = segment(file.name.slice(0, -ext.length))
      const indexes = options.indexNames ?? (ext === '.mdx' ? ['index', 'Index'] : ['index'])
      const parts = indexes.includes(stem) ? dirs : [...dirs, stem]
      if (parts.includes('index.html')) throw Error('Reserved index.html segment in ' + source)

      const keys = parameters(parts, source)
      const companion = source.slice(0, -ext.length) + '.data.ts'
      const data = existsSync(companion) ? companion : undefined
      const error = !dirs.length && stem === '404'
      const template = { source, parts, keys, data, error }
      if (!options.wrap && !options.resolvePage) {
        templates.push(template)
        continue
      }
      // A dynamic template compiles once. Its data file supplies per-URL head and props.
      const path = error
        ? '/404.html'
        : '/' + parts.map((p) => (p.startsWith('[') ? p : encodeURIComponent(p)) + '/').join('')
      const relativeSource = normalizePath(relative(config.root, source))
      const result = options.resolvePage?.({ path, source: relativeSource })
      if (result === false) continue
      if (
        result !== undefined &&
        (!result ||
          typeof result !== 'object' ||
          Object.getPrototypeOf(result) !== Object.prototype ||
          Object.keys(result).some((k) => k !== 'head' && k !== 'wrap'))
      )
        throw Error('Expected resolvePage to return { head, wrap }, false or undefined for ' + path)
      const wrap = result?.wrap ?? options.wrap
      const head = result?.head
      if (head !== undefined) validateHead(head)
      templates.push(
        wrap !== undefined
          ? { ...template, ...create({ path, source: relativeSource, wrap, head }) }
          : { ...template, head },
      )
    }
  }
  if (config.command === 'serve' || existsSync(dir)) visit(dir, [])
  if (!templates.length && (options.mode === 'static' || (options.dir && skipped))) {
    const message =
      'No static pages in ' +
      dir +
      '. ' +
      (skipped ? 'Found ' + skipped + '. ' : '') +
      'Expected ' +
      extensions.join(' or ') +
      '. Use index' +
      extensions[0] +
      ' for /, enable mdx for .mdx files, or configure entries for custom modules.'
    if (options.mode === 'static' && config.command === 'build') throw Error(message)
    config.logger.warnOnce('[sidepages] ' + message)
  }
  return { templates, options, config, modules, folders }
}

export type Discovery = Awaited<ReturnType<typeof scan>>

// Reserve all concrete outputs before rendering any component.
export async function expand(
  { templates, config, options }: Discovery,
  importer: ImportData,
  partial = false,
) {
  const selected = new Set(Array.isArray(options.hydrate) ? options.hydrate : [])
  const pages: Page[] = []
  const urls: Record<string, string> = {}
  let notFound: string | null = null
  const owners = new Map<string, string>()
  const directories = new Map<string, string>()
  function reserve(file: string, owner: string) {
    const key = file.normalize('NFC').toLowerCase()
    for (let i = key.indexOf('/'); i >= 0; i = key.indexOf('/', i + 1)) {
      directories.set(key.slice(0, i), owner)
      const parent = owners.get(key.slice(0, i))
      if (parent) throw Error('Output conflict at ' + file + ': ' + parent + ' and ' + owner)
    }
    const other = owners.get(key) ?? directories.get(key)
    if (other) throw Error('Output conflict at ' + file + ': ' + other + ' and ' + owner)
    owners.set(key, owner)
  }
  const publicPaths = new Set<string>()
  if (config.publicDir && config.build.copyPublicDir && existsSync(config.publicDir)) {
    for (const file of readdirSync(config.publicDir, { recursive: true, withFileTypes: true })) {
      const name = normalizePath(relative(config.publicDir, join(file.parentPath, file.name)))
      if (!file.isDirectory()) {
        reserve(name, 'public/' + name)
        publicPaths.add(name.normalize('NFC'))
      }
    }
  }
  const publicFiles = new Set(owners.keys())
  reserve(manifestFile, 'SidePages manifest')

  for (const template of templates) {
    const { source, error } = template
    const entries = await loadData(template, importer)
    for (const [index, { parts, props, head }] of entries.entries()) {
      const owner = template.data ? source + ' via ' + template.data + ' entry ' + (index + 1) : source
      const path = '/' + parts.map((p) => encodeURIComponent(p) + '/').join('')
      if (/^\/(api|node_modules|__vite[^/]*|%40[^/]*)\//.test(path))
        throw Error('Reserved URL ' + path + ' in ' + owner)

      const output = error ? '404.html' : [...parts, 'index.html'].join('/')
      reserve(output, path + ' (' + owner + ')')
      if (error) notFound = output
      else urls[path] = output
      const hydrate = !error && (options.hydrate === true || selected.has(path))
      const payload = hydrate ? serializeProps(props, path, source) : undefined
      pages.push({ id: template.id ?? source, source, output, path, props, head, payload })
    }
  }

  // Only the complete production map can reject unknown hydration targets.
  const site = plan(
    partial && Array.isArray(options.hydrate) ? { ...options, hydrate: false } : options,
    config.base,
    urls,
    notFound,
  )
  if (site.spa) reserve(site.spa.fallback, 'SPA entry')
  return { site, pages, publicFiles, publicPaths }
}
export type Project = Awaited<ReturnType<typeof expand>>
