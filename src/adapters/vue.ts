import { createSSRApp, h, type ComponentOptions, type FunctionalComponent } from 'vue'
import { renderToString, type SSRContext } from 'vue/server-renderer'
import type { Adapter } from '../core/render.js'

export const vue: Adapter = {
  runtime: 'vue',
  extensions: ['.vue'],
  clientDeps: ['vue'],
  // Both Vue renderers live in the same ESM files. Give the hydration tree
  // its own module identities so createSSRApp stays out of the SPA. Keep
  // styles and assets shared, including those imported by virtual SFC blocks.
  isolateModule(id) {
    // MDX, including the external Rollup integration, selects its parser by
    // the final extension. Preserve it while isolating imports from the SPA.
    if (/^(?:[A-Za-z]:)?\/[^?]*\.mdx$/.test(id)) return id + '?sidepages-page.mdx'
    if (/[?&]vue&type=(script|template)\b/.test(id)) return id.replace('?', '?sidepages-page&')
    if (/^(?:[A-Za-z]:)?\/[^?]*\.(?:[cm]?[jt]sx?|vue)$/.test(id)) return id + '?sidepages-page'
  },
  // Vue starts Teleport hydration at head.firstChild. Keep charset first on
  // the wire for encoding detection, then expose the Teleport anchor on mount.
  client: `import {createSSRApp,h} from 'vue'
    const head=document.head, charset=head.firstChild
    if(charset?.matches?.('meta[charset]') && charset.nextSibling?.nodeType===8) head.append(charset)
    const page=typeof Page==='function'?{render:()=>h(Page,props)}:{...Page,inheritAttrs:false}
    createSSRApp(page,typeof Page==='function'?null:props).mount(root)`,
  async render(component, props) {
    // Keep undeclared loader values from falling through to the root HTML element.
    // MDX default exports are functions. Object spread would discard their render logic.
    const app =
      typeof component === 'function'
        ? createSSRApp({ render: () => h(component as FunctionalComponent, props) })
        : createSSRApp({ ...(component as ComponentOptions), inheritAttrs: false }, props)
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
      '<!doctype html><html><head><meta charset="utf-8">' +
      (targets.head ?? '') +
      '</head><body>' +
      body +
      '</body></html>'
    )
  },
}
