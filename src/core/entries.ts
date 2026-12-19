import { createHash } from 'node:crypto'
import { realpathSync, statSync } from 'node:fs'
import { inside } from './paths.js'
import { isAbsolute, relative, resolve } from 'node:path'
import { normalizePath, type Plugin } from 'vite'
import { normalized } from './routes.js'
import { validateHead, type PageHead, type Template } from './data.js'

export interface PageEntry {
  /** Canonical URL with trailing slash, without Vite base. */
  path: string
  /** Root-relative module filename, e.g. pages/Index.mdx. */
  source: string
  /** Default export creates a component from { path, Page }. */
  wrap?: string
  head?: PageHead
}

export interface ResolvedPage {
  readonly path: string
  readonly source: string
  readonly output: string
  readonly entry: string | null
  readonly imports: readonly string[]
  readonly chunks: readonly string[]
  readonly css: readonly string[]
}

export type Modules = Map<string, string>

// Only create modules for concrete, validated records. Never send the resolver
// function, the other pages or build-only metadata to the browser.
/** @internal */
export function explicitTemplates(root: string, rows: readonly PageEntry[], modules: Modules): Template[] {
  if (!Array.isArray(rows)) throw Error('entries() must return an array')
  const create = entryFactory(root, modules)
  return Array.from(rows, (row: PageEntry, index) => {
    if (
      !row ||
      typeof row !== 'object' ||
      Object.keys(row).some((key) => !['path', 'source', 'wrap', 'head'].includes(key))
    )
      throw Error('Invalid SidePages entry ' + (index + 1))
    const { path } = row
    if (typeof path !== 'string' || !path.endsWith('/') || normalized(path) !== path)
      throw Error('Expected canonical entry path with trailing slash: ' + path)
    const parts = path === '/' ? [] : path.slice(1, -1).split('/').map(decodeURIComponent)
    if (parts.some((part) => part === 'index.html' || /[\[\]]/.test(part)))
      throw Error('Expected concrete entry path: ' + path)
    return { ...create(row), parts, keys: [], error: false }
  })
}

/** @internal */
export function entryFactory(root: string, modules: Modules) {
  const base = realpathSync(root)
  function local(name: string, path: string) {
    if (
      typeof name !== 'string' ||
      !name ||
      isAbsolute(name) ||
      /[?#\0]/.test(name) ||
      /\.data\.ts$/.test(name)
    )
      throw Error('Invalid entry module for ' + path + ': ' + name)
    const file = resolve(root, name)
    if (
      !inside(root, file) ||
      !statSync(file, { throwIfNoEntry: false })?.isFile() ||
      !inside(base, realpathSync(file))
    )
      throw Error('Expected entry file inside Vite root for ' + path + ': ' + name)
    return normalizePath(file)
  }
  return (row: PageEntry) => {
    const { path, head } = row
    const source = local(row.source, path)
    const wrap = row.wrap === undefined ? undefined : local(row.wrap, path)
    if (head !== undefined) validateHead(head)
    const specifier = (file: string) => JSON.stringify('/' + normalizePath(relative(root, file)))
    const code =
      'import Page from ' +
      specifier(source) +
      '\n' +
      (wrap
        ? 'import wrap from ' +
          specifier(wrap) +
          '\nexport default wrap({path:' +
          JSON.stringify(path) +
          ',Page})'
        : 'export default Page')
    const id =
      'virtual:sidepages/page-' +
      createHash('sha256').update(path).update(code).digest('hex').slice(0, 24) +
      '.js'
    modules.set(id, code)
    return { source, id, head }
  }
}

// The SSR build is separate from the client plugin. Reuse its exact snapshot.
/** @internal */
export function entryPlugin(modules: Modules): Plugin {
  return {
    name: 'sidepages:entries',
    resolveId(id) {
      if (modules.has(id)) return '\0' + id
    },
    load(id) {
      if (id.startsWith('\0')) return modules.get(id.slice(1))
    },
  }
}
