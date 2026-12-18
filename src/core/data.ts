import { segment } from './routes.js'

/** Page metadata. Supplied fields take precedence over component metadata. */
export interface PageHead {
  title?: string
  description?: string
  /** HTTP(S) URL or root-relative URL including any deployment base. */
  canonical?: string
}

/** Return only metadata when the component needs no props. */
export interface HeadOnly {
  head: PageHead
  props?: never
}

/** Result of load(). Hydrated props are public and must round-trip through JSON. */
export interface PageData<Props extends object = Record<string, unknown>> {
  props: Props
  head?: PageHead
}

/** One entry returned by getStaticPaths(). Supply one raw string per named segment. */
export interface StaticPath<Props extends object = Record<string, unknown>> extends PageData<Props> {
  params: Record<string, string>
}

export interface Template {
  source: string
  parts: string[]
  keys: string[]
  data?: string
  error: boolean
}

export type ImportData = (file: string) => Promise<Record<string, unknown>>

export function parameters(parts: string[], source: string) {
  const keys: string[] = []
  for (const part of parts) {
    if (!/[\[\]]/.test(part)) continue
    const key = /^\[([A-Za-z_][A-Za-z0-9_]*)\]$/.exec(part)?.[1]
    if (!key || keys.includes(key))
      throw Error('Invalid or repeated dynamic segment ' + part + ' in ' + source)
    keys.push(key)
  }
  return keys
}

function record(value: unknown): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  )
}

function validate(template: Template, value: unknown) {
  if (!record(value)) throw Error('Expected a page data object')
  const { params, props = {}, head = {} } = value
  if (!record(props)) throw Error('props must be an object')
  if (!record(head)) throw Error('head must be an object')
  for (const [key, item] of Object.entries(head)) {
    if (!['title', 'description', 'canonical'].includes(key) || typeof item !== 'string')
      throw Error('Invalid head.' + key)
    if (
      key === 'canonical' &&
      !((/^https?:\/\//i.test(item) && URL.canParse(item)) || /^\/(?![\/\\])/.test(item))
    )
      throw Error('head.canonical must be an HTTP(S) URL or root-relative path')
  }
  const parts = template.parts.map((part) => {
    if (!part.startsWith('[')) return part
    const key = part.slice(1, -1)
    if (!record(params) || !Object.hasOwn(params, key) || typeof params[key] !== 'string')
      throw Error('Missing or invalid params.' + key)
    const input = params[key]
    if (input.trim() !== input || input === 'index.html' || /[\uD800-\uDFFF]/u.test(input))
      throw Error('Invalid path segment for params.' + key)
    return segment(input)
  })
  if (
    params !== undefined &&
    (!record(params) || !template.keys.length || Object.keys(params).length !== template.keys.length)
  )
    throw Error('Expected exactly these parameters: ' + template.keys.join(', '))
  return { parts, props, head: head as PageHead }
}

export async function loadData(template: Template, importer: ImportData) {
  if (!template.data && template.keys.length)
    throw Error(
      'Dynamic template ' +
        template.source +
        ' requires ' +
        template.source.replace(/\.[^.]+$/, '.data.ts') +
        ' exporting getStaticPaths(). Return one entry per URL.',
    )
  if (!template.data) return [{ parts: template.parts, props: {}, head: {} }]
  const dynamic = template.keys.length > 0
  const method = dynamic ? 'getStaticPaths' : 'load'
  const file = template.data
  const context = method + ' for /' + template.parts.join('/') + ' (' + file + ')'
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const execute = async () => {
      const module = await importer(file)
      const loader = module[method]
      if (typeof loader !== 'function') throw Error('Expected an exported ' + method + '()')
      const result: unknown = await loader()
      const rows = dynamic ? result : [result]
      if (!Array.isArray(rows)) throw Error('Expected an array of static paths')
      return Array.from(rows, (row, i) => {
        try {
          return validate(template, row)
        } catch (error) {
          throw Error('entry ' + (i + 1) + ': ' + String(error), { cause: error })
        }
      })
    }
    return await Promise.race([
      execute(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(Error('Data loading exceeded 30 seconds')), 30_000)
      }),
    ])
  } catch (error) {
    throw Error('SidePages ' + context + ': ' + String(error), { cause: error })
  } finally {
    clearTimeout(timer)
  }
}
