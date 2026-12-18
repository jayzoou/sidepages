import { createSSRApp, type ComponentOptions } from 'vue'
import { renderToString, type SSRContext } from 'vue/server-renderer'
import type { Adapter } from '../core/render.js'

export const vue: Adapter = {
  extensions: ['.vue'],
  clientDeps: ['vue'],
  // Both Vue renderers live in the same ESM files. Give the hydration tree
  // its own module identities so createSSRApp stays out of the SPA. Keep
  // styles and assets shared, including those imported by virtual SFC blocks.
  isolateModule(id) {
    if (/[?&]vue&type=(script|template)\b/.test(id)) return id.replace('?', '?sidepages-page&')
    if (/^(?:[A-Za-z]:)?\/[^?]*\.(?:[cm]?[jt]sx?|vue)$/.test(id)) return id + '?sidepages-page'
  },
  client: `import {createSSRApp} from 'vue'
    createSSRApp({...Page,inheritAttrs:false},props).mount(root)`,
  async render(component, props) {
    // Keep undeclared loader values from falling through to the root HTML element.
    const page = { ...(component as ComponentOptions), inheritAttrs: false }
    const app = createSSRApp(page, props)
    const context: SSRContext = {}
    const errors: unknown[] = []
    app.config.errorHandler = (error) => {
      errors.push(error)
    }
    const body = await renderToString(app, context)
    if (errors.length) throw errors[0]
    const targets = context.teleports ?? {}
    for (const target of Object.keys(targets)) {
      if (target !== 'head') throw Error('Unsupported static Teleport target: ' + target)
    }
    return (
      '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
      (targets.head ?? '') +
      '</head><body>' +
      body +
      '</body></html>'
    )
  },
}
