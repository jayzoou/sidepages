import Module from 'node:module'
import { join, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { channel } from 'node:diagnostics_channel'
import type { Page } from './pages.js'
import type { Adapter } from './render.js'

export async function renderPage(
  adapter: Adapter,
  page: Pick<Page, 'source' | 'path' | 'props'> & { payload?: string },
  load: () => Promise<{ default?: unknown }>,
) {
  const controller = new AbortController()
  const { signal } = controller
  // Release completed pages immediately, even during a long batch.
  const timer = setTimeout(
    () => controller.abort(new DOMException('Page render timed out', 'TimeoutError')),
    30_000,
  ).unref()
  try {
    return await Promise.race([
      (async () => {
        const mod = await load()
        if (!mod.default) throw Error('Expected a default page component')
        return adapter.render(mod.default, page.props, signal, page.payload !== undefined)
      })(),
      new Promise<never>((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      ),
    ])
  } catch (error) {
    const hint = /(?:window|document|localStorage|navigator) is not defined/.test(String(error))
      ? ' Move browser-only code into useEffect or onMounted on a hydrated page.'
      : ''
    throw Error(
      'SidePages failed to render ' + page.path + ' (' + page.source + '): ' + String(error) + hint,
      {
        cause: error,
      },
    )
  } finally {
    clearTimeout(timer)
  }
}

export interface Job {
  path: string
  source: string
  props: Record<string, unknown>
  entry: string
  payload?: string
  tracked: boolean
  dir?: string
}
export interface Batch {
  compiled: string
  connected: boolean
  jobs: Job[]
  runtime: Adapter['runtime']
}
type Result = { markup: string; used: string[] }

// A URL query gives each page fresh ESM state. Node does not propagate queries
// to dependencies, so carry the page key across this build's own chunk edges.
// External packages, data imports and concurrent builds keep their normal URLs.
function pageHooks(compiled: string, connected: boolean) {
  if (!connected || !Module.registerHooks) return
  const prefix = pathToFileURL(compiled + sep).href
  // This private directory holds only this build's generated modules.
  return Module.registerHooks({
    resolve(specifier, context, next) {
      const result = next(specifier, context)
      const parent = context.parentURL
      if (parent?.startsWith(prefix) && result.url.startsWith(prefix) && result.url.endsWith('.mjs')) {
        const index = parent.indexOf('?sidepages=')
        if (index !== -1) return { ...result, url: result.url + parent.slice(index) }
      }
      return result
    },
  })
}

export async function renderBatch({ compiled, connected, jobs }: Batch, adapter: Adapter) {
  const hooks = pageHooks(compiled, connected)
  const results: Result[] = []
  try {
    for (const [index, job] of jobs.entries()) {
      const url = (name: string) =>
        pathToFileURL(join(job.dir ?? compiled, name)).href + (job.dir ? '' : '?sidepages=' + index)
      const used: Iterable<string> = job.tracked ? (await import(url('used.mjs'))).used : []
      const markup = await renderPage(adapter, job, () => import(url(job.entry)))
      results.push({ markup, used: [...used] })
    }
    return results
  } finally {
    hooks?.deregister()
  }
}

// Each worker owns one bounded ESM registry, including on failed imports.
export async function isolatedBatch(data: Batch) {
  const worker = new Worker(new URL('./worker.js', import.meta.url), {
    workerData: { ...data, started: performance.now() },
    // Inherit Node's filtered flags by default (e.g. --expose-gc is not a worker option).
    ...(process.execArgv.some((a) => a.startsWith('--input-type=')) ? { execArgv: [] } : {}),
  })
  try {
    return await new Promise<Result[]>((resolve, reject) => {
      worker.once('error', reject)
      worker.once('exit', (code) =>
        reject(Error('SidePages render worker exited before completion: ' + code)),
      )
      worker.once('message', ({ results, startupMs }) => {
        channel('sidepages:worker').publish({ startupMs, pages: data.jobs.length })
        resolve(results)
      })
    })
  } finally {
    await worker.terminate()
  }
}
