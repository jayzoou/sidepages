import { buildCache } from './cache.js'
import type { ResolvedConfig, Rollup } from 'vite'

type Runtime = 'react' | 'vue'

// Keep the optional peer out of the exported types and out of non-MDX projects.
async function compiler(runtime: Runtime, development: boolean) {
  const { default: mdx } = await import('@mdx-js/rollup').catch((cause: NodeJS.ErrnoException) => {
    if (cause.code !== 'ERR_MODULE_NOT_FOUND') throw cause
    throw Error(
      "MDX needs npm install -D @mdx-js/rollup@3. Already configured a compiler? Use mdx: 'external'.",
      { cause },
    )
  })
  return mdx({ jsxImportSource: runtime, development })
}

export function checkCompiler(config: ResolvedConfig) {
  if (config.plugins.some((p) => p.name === '@mdx-js/rollup'))
    throw Error("Duplicate MDX compiler. Use mdx: 'external' with @mdx-js/rollup.")
}

// Each Vite build or dev server owns its processor. Leave raw assets and other
// Vite queries alone. This hook also runs in the isolated SSR sub-build.
export function mdxTransform(
  runtime: Runtime,
  config: ResolvedConfig,
  target: 'client' | 'ssr',
  enabled = true,
) {
  let pending: ReturnType<typeof compiler> | undefined
  let cache: ReturnType<typeof buildCache>
  return {
    async transform(code: string, id: string): Promise<Rollup.TransformResult> {
      if (!pending) {
        if (enabled && config.command === 'build') cache = buildCache(config, runtime, target)
        pending = compiler(runtime, !config.isProduction)
      }
      const plugin = await pending
      const key = cache?.key(id, code)
      if (cache && key) {
        const cached = cache.get(key)
        if (cached) return cached
      }
      const result = await plugin.transform(code, id)
      if (!result) return
      const output = {
        code: result.code,
        map: typeof result.map === 'object' && result.map ? JSON.stringify(result.map) : result.map,
      }
      if (cache && key) cache.put(key, output)
      return output
    },
    async finish(error?: unknown) {
      if (!error) await cache?.finish()
      cache = undefined
      pending = undefined
    },
  }
}
