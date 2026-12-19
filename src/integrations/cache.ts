import { createHash, randomUUID } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { inside } from '../core/paths.js'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'
import type { ResolvedConfig } from 'vite'

const hash = (value: string | Buffer) => createHash('sha256').update(value).digest('hex')
const limit = 32 * 1024 * 1024
const recordLimit = 1024 * 1024
type Result = { code: string; map?: string | null; used?: string[]; signature?: string }

function lock(root: string) {
  for (let dir = root; ; dir = dirname(dir)) {
    for (const name of ['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb']) {
      const file = join(dir, name)
      if (existsSync(file)) return hash(readFileSync(file))
    }
    if (dirname(dir) === dir) return ''
  }
}

// Independent snapshots share size, corruption and publication guards.
export function buildCache(config: ResolvedConfig, runtime: string, target: 'client' | 'ssr' | 'render') {
  const pages = target === 'render'
  const stats = channel(pages ? 'sidepages:render' : 'sidepages:mdx')
  const dir = join(config.cacheDir, 'sidepages')
  for (const root of [config.publicDir, resolve(config.root, config.build.outDir)]) {
    if (!root) continue
    if (relative(root, dir) === '' || inside(root, dir)) return
  }
  const file = join(dir, hash(config.root).slice(0, 16) + '-' + runtime + '-' + target + '.cache')
  let salt: string
  try {
    let manifests: string[] = []
    if (pages) {
      manifests = [
        new URL('../../package.json', import.meta.url),
        import.meta.resolve(runtime + '/package.json'),
        ...(runtime === 'react' ? [import.meta.resolve('react-dom/package.json')] : []),
      ].map((url) => hash(readFileSync(new URL(url))))
    } else {
      const compiler = fileURLToPath(import.meta.resolve('@mdx-js/rollup'))
      const core = createRequire(compiler).resolve('@mdx-js/mdx')
      manifests = [compiler, core].map((entry) => hash(readFileSync(join(dirname(entry), 'package.json'))))
    }
    salt = hash(
      JSON.stringify([
        1,
        config.root,
        config.mode,
        config.isProduction,
        process.version,
        runtime,
        target,
        manifests,
        lock(config.root),
      ]),
    )
  } catch {
    return
  }
  const snapshot = new Map<string, string>()
  try {
    if (statSync(file).size <= limit) {
      for (const line of readFileSync(file, 'utf8').split('\n')) {
        if (line.length > 65) snapshot.set(line.slice(0, 64), line.slice(65))
      }
    }
  } catch {
    /* Empty or unavailable cache. */
  }
  let hits = 0,
    misses = 0,
    bytes = 0
  const next = new Map<string, string>()
  function keep(key: string, value: string) {
    const size = value.length + 66
    if (bytes + size > limit || next.has(key)) return
    next.set(key, value)
    bytes += size
  }
  return {
    key(id: string, code: string) {
      return hash(salt + JSON.stringify(id) + code)
    },
    get(key: string, signature?: (used: string[]) => string): Result | undefined {
      const stored = snapshot.get(key)
      if (stored)
        try {
          const value = JSON.parse(
            inflateSync(Buffer.from(stored, 'base64'), { maxOutputLength: recordLimit }).toString(),
          )
          if (
            value.key === key &&
            typeof value.code === 'string' &&
            (pages
              ? signature &&
                Array.isArray(value.used) &&
                value.used.length > 0 &&
                value.used.every((name: unknown) => typeof name === 'string') &&
                signature(value.used) === value.signature
              : value.map == null || typeof value.map === 'string')
          ) {
            hits++
            keep(key, stored)
            return pages ? { code: value.code, used: value.used } : { code: value.code, map: value.map }
          }
        } catch {
          /* A malformed entry is a cache miss. */
        }
      misses++
    },
    put(key: string, result: Result) {
      if (bytes >= limit) return
      const text = JSON.stringify({ key, ...result })
      if (Buffer.byteLength(text) <= recordLimit)
        keep(key, deflateSync(text, { level: 1, memLevel: 4 }).toString('base64'))
    },
    async finish() {
      stats.publish({ target, hits, misses, bytes })
      if (!misses && next.size === snapshot.size) return
      const temp = file + '.' + randomUUID()
      try {
        await mkdir(dir, { recursive: true })
        await writeFile(temp, Array.from(next, ([key, value]) => key + ' ' + value + '\n').join(''), {
          flag: 'wx',
          mode: 0o600,
        })
        await rename(temp, file)
      } catch {
        await unlink(temp).catch(() => {})
        config.logger.warnOnce('[sidepages] Build cache unavailable, continuing without persistence')
      }
    },
  }
}
