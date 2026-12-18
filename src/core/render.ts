import type { PageHead } from './data.js'
import { defaultTreeAdapter as dom, html as spec, parse, serialize, type DefaultTreeAdapterMap } from 'parse5'
import type { Page } from './pages.js'

export interface Adapter {
  extensions: string[]
  client: string
  isolateModule?(id: string): string | undefined
  clientDeps: string[]
  preamble?: string
  render(
    component: unknown,
    props: Record<string, unknown>,
    signal: AbortSignal,
    hydrate: boolean,
  ): Promise<string>
}

// A static document owns its head. Never copy the SPA template or its preload graph.
export async function renderPage(adapter: Adapter, page: Page, load: () => Promise<{ default?: unknown }>) {
  const signal = AbortSignal.timeout(30_000)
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
  }
}

function mergeHead(head: DefaultTreeAdapterMap['element'], data: PageHead) {
  const seen = new Set<string>()
  for (const node of [...head.childNodes]) {
    if (!('tagName' in node) || node.attrs.some((a) => a.name === 'itemprop')) continue
    const attr = (key: string) => node.attrs.find((a) => a.name === key)?.value.toLowerCase()
    const key =
      node.tagName === 'title'
        ? 'title'
        : node.tagName === 'meta' && attr('name') === 'description'
          ? 'description'
          : node.tagName === 'link' && attr('rel') === 'canonical'
            ? 'canonical'
            : null
    if (!key) continue
    if (data[key] !== undefined || seen.has(key)) dom.detachNode(node)
    seen.add(key)
  }
  // Pass text and attributes to the serializer, never interpolate loader values into HTML.
  function append(tag: string, attrs: Record<string, string>) {
    const el = dom.createElement(
      tag,
      spec.NS.HTML,
      Object.entries(attrs).map(([name, value]) => ({ name, value })),
    )
    dom.appendChild(head, el)
    return el
  }
  if (data.title !== undefined) dom.insertText(append('title', {}), data.title)
  if (data.description !== undefined) append('meta', { name: 'description', content: data.description })
  if (data.canonical !== undefined) append('link', { rel: 'canonical', href: data.canonical })
}

export function documentHtml(
  html: string,
  styles: Iterable<string>,
  data: PageHead,
  options: {
    hydration?: { src: string; payload: string }
    devClient?: string
    onAsset?: (url: string) => void
    checkAsset?: (url: string) => void
  } = {},
) {
  const tree = parse(html)
  let body: DefaultTreeAdapterMap['element'] | undefined
  function check(parent: DefaultTreeAdapterMap['parentNode']) {
    for (const node of parent.childNodes) {
      if (!('tagName' in node)) continue
      if (node.tagName === 'body') body = node
      if (node.tagName === 'head') mergeHead(node, data)
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]))
      const rel = attrs.rel?.toLowerCase().split(/\s+/)
      if (options.checkAsset) {
        if (attrs.src && ['img', 'source', 'video', 'audio', 'track', 'embed'].includes(node.tagName))
          options.checkAsset(attrs.src)
        if (attrs.poster) options.checkAsset(attrs.poster)
        if (
          node.tagName === 'link' &&
          attrs.href &&
          rel?.some((token) => ['stylesheet', 'preload', 'icon'].includes(token)) &&
          attrs.as?.toLowerCase() !== 'script'
        )
          options.checkAsset(attrs.href)
      }
      if (options.onAsset) {
        for (const { name, value } of node.attrs) {
          if (['src', 'href', 'poster', 'data', 'imagesrc', 'content'].includes(name)) options.onAsset(value)
          if (name === 'srcset' || name === 'imagesrcset')
            for (const item of value.split(',')) options.onAsset(item.trim().split(/\s+/)[0]!)
          if (name === 'style')
            for (const url of value.matchAll(/url\(\s*['"]?([^'")\s]+)/gi)) options.onAsset(url[1]!)
        }
      }
      if (
        (node.tagName === 'script' && !/^application\/(ld\+)?json$/i.test(attrs.type ?? '')) ||
        (node.tagName === 'link' &&
          (rel?.includes('modulepreload') || attrs.as?.toLowerCase() === 'script')) ||
        node.attrs.some(
          (a) =>
            /^on/i.test(a.name) ||
            (/^(?:src|href|formaction|action)$/.test(a.name) &&
              /^\s*(javascript|file):/i.test(a.value.replace(/[\t\r\n]/g, ''))),
        )
      )
        throw Error('Unsupported script or browser-only action in static HTML: <' + node.tagName + '>')
      check(node)
    }
  }
  check(tree)
  if (options.hydration) {
    const { src, payload } = options.hydration
    const container = body!
    const root = dom.createElement('div', spec.NS.HTML, [{ name: 'id', value: 'sidepages-root' }])
    for (const node of [...container.childNodes]) {
      dom.detachNode(node)
      dom.appendChild(root, node)
    }
    dom.appendChild(container, root)
    const dataScript = dom.createElement('script', spec.NS.HTML, [
      { name: 'type', value: 'application/json' },
    ])
    dom.insertText(dataScript, payload)
    dom.appendChild(container, dataScript)
    dom.appendChild(
      container,
      dom.createElement('script', spec.NS.HTML, [
        { name: 'type', value: 'module' },
        { name: 'src', value: src },
      ]),
    )
  }
  const escape = (url: string) =>
    url.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;')
  const links = [...styles].map((url) => '<link rel="stylesheet" href="' + escape(url) + '">').join('')
  const { devClient } = options
  const client = devClient ? '<script type="module" src="' + escape(devClient) + '"></script>' : ''
  return serialize(tree).replace('</head>', () => links + client + '</head>')
}
