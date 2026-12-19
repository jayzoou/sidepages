import { plugin } from './core/plugin.js'
import type { Options } from './core/routes.js'

const { vue } = await import('./adapters/vue.js').catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND' && error.code !== 'ERR_PACKAGE_PATH_NOT_EXPORTED') throw error
  throw Error('sidepages/vue requires vue@^3.5.0. Install them in your Vite project. ' + error.message, {
    cause: error,
  })
})

export type { PageHead, HeadOnly, PageData, StaticPath } from './core/data.js'
export type { PageEntry, ResolvedPage } from './core/entries.js'
export type { Options }
/** Add standalone Vue pages to Vite. Defaults to hybrid mode with no hydration. */
export default function pages(options: Options = {}) {
  return plugin(options, vue)
}
