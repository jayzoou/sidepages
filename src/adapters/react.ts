import { text } from 'node:stream/consumers'
import { createElement as h, type ComponentType } from 'react'
import { prerenderToNodeStream } from 'react-dom/static'
import type { Adapter } from '../core/render.js'

export const react: Adapter = {
  extensions: ['.tsx', '.jsx'],
  clientDeps: ['react-dom/client'],
  preamble: "import '@vitejs/plugin-react/preamble'",
  client: `import {createElement} from 'react'
    import {hydrateRoot} from 'react-dom/client'
    hydrateRoot(root,createElement(Page,props))`,
  async render(component, props, signal, hydrate) {
    const page = h(component as ComponentType<Record<string, unknown>>, props)
    // A sibling <head> changes React's useId tree path. Keep a single child
    // through to the hydrated subtree and add document defaults after rendering.
    const doc = hydrate
      ? h('html', null, h('body', null, page))
      : h(
          'html',
          null,
          h(
            'head',
            null,
            h('meta', { charSet: 'utf-8' }),
            h('meta', { name: 'viewport', content: 'width=device-width, initial-scale=1' }),
          ),
          h('body', null, page),
        )
    const errors: unknown[] = []
    const { prelude } = await prerenderToNodeStream(doc, {
      signal,
      onError(error) {
        errors.push(error)
      },
    })
    const html = await text(prelude)
    if (errors.length) throw errors[0]
    return hydrate
      ? html.replace(
          '<head>',
          '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
        )
      : html
  },
}
