import { serializeProps } from './hydration.js'
import { loadData, parameters, type Template, type ImportData, type PageData } from './data.js'
import { existsSync, readdirSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { normalizePath, type ResolvedConfig } from 'vite'
import { plan, segment, type Options } from './routes.js'

export const manifestFile = 'sidepages.json'
export interface Page extends Required<PageData> {
  source: string
  payload?: string
  output: string
  path: string
}
export function scan(config: ResolvedConfig, options: Options, extensions: string[]) {
  const dir = resolve(config.root, options.dir ?? 'src/static-pages')
  if (!relative(config.root, dir) || relative(config.root, dir).startsWith('..'))
    throw Error('Page directory must be inside the Vite root: ' + dir)
  const templates: Template[] = []
  function visit(folder: string, dirs: string[]) {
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
      if (!file.isFile() || !ext || /\.(?:test|spec|data)\.[^.]+$/.test(file.name)) continue
      const stem = segment(file.name.slice(0, -ext.length))
      const parts = stem === 'index' ? dirs : [...dirs, stem]
      if (parts.includes('index.html')) throw Error('Reserved index.html segment in ' + source)

      const keys = parameters(parts, source)
      const companion = source.slice(0, -ext.length) + '.data.ts'
      const data = existsSync(companion) ? companion : undefined
      templates.push({ source, parts, keys, data, error: !dirs.length && stem === '404' })
    }
  }
  if (existsSync(dir)) visit(dir, [])
  return { dir, templates, options, config }
}

export type Discovery = ReturnType<typeof scan>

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
      pages.push({ source, output, path, props, head, payload })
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
