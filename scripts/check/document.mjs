import { createHash } from 'node:crypto'
import { parse } from 'parse5'

export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const spaces = (value) => value.replace(/\s+/g, ' ').trim()

// HTTP and browser checks must apply the same byte policy.
export function compareAsset(body, { hash, length, comments }) {
  if (digest(body) === hash) return 'ok'
  if (
    comments?.length &&
    body.length > length &&
    digest(body.subarray(0, length)) === hash &&
    comments.some((comment) => body.subarray(length).equals(Buffer.from('\n/* ' + comment + ' */\n')))
  )
    return 'script-comment'
  return 'bytes'
}

// Match the root, sibling props and module emitted by core/render.ts.
// This checks the build contract only. Executing a control still needs an end-to-end test.
function hydration(body) {
  const elements = body.childNodes.filter((node) => node.tagName)
  const root = elements.findIndex((node) =>
    node.attrs.some((a) => a.name === 'id' && a.value === 'sidepages-root'),
  )
  if (root < 0) return
  const script = (node, type) =>
    node?.tagName === 'script' && node.attrs.some((a) => a.name === 'type' && a.value === type)
  const props = elements[root + 1]
  const entry = elements[root + 2]
  if (!script(props, 'application/json') || !script(entry, 'module')) return
  try {
    JSON.parse(props.childNodes.map((node) => node.value).join(''))
    return entry.attrs.find((a) => a.name === 'src' && a.value.trim())?.value
  } catch {
    return undefined
  }
}

// Compare parsed documents, not keyword matches in source or script payloads.
// Ignore comments, attribute order and ordinary formatting whitespace.
export function documentInfo(bytes, policy) {
  const text = []
  const scripts = []
  const styles = []
  let base
  let hydrationSrc
  const structure = []
  function walk(node, body = false, literal = false, inert = false) {
    const tag = node.tagName
    if (node.nodeName === '#text') {
      const value = literal ? node.value : spaces(node.value)
      if (value) structure.push(['text', value])
      if (body) text.push(node.value)
      return
    }
    if (tag) {
      const attr = (name) => node.attrs.find((a) => a.name === name)?.value
      if (tag === 'base' && base === undefined && !inert) base = attr('href')
      if (
        tag === 'link' &&
        !inert &&
        attr('rel')?.toLowerCase().split(/\s+/).includes('stylesheet') &&
        attr('href')
      )
        styles.push(attr('href'))
      if (
        tag === 'meta' &&
        node.parentNode?.tagName === 'head' &&
        policy?.ignoreMeta?.includes(attr('name')) &&
        node.attrs.every((a) => ['name', 'content'].includes(a.name))
      )
        return
      const attrs = node.attrs
        .filter((a) => !(policy?.ignoreNonce && (tag === 'script' || tag === 'style') && a.name === 'nonce'))
        .map(({ name, prefix, value }) => [prefix, name, value])
        .sort()
      structure.push([tag, attrs])
      if (
        tag === 'script' &&
        !inert &&
        !node.attrs.some((a) => a.name === 'type' && /^application\/(ld\+)?json$/i.test(a.value.trim()))
      ) {
        const src = node.attrs.find((a) => a.name === 'src')?.value
        scripts.push(src ?? 'inline:' + digest(node.childNodes.map((n) => n.value).join('')))
      }
      if (tag === 'body') {
        body = true
        hydrationSrc = hydration(node)
      }
      if (
        ['script', 'style', 'template', 'noscript'].includes(tag) ||
        node.attrs.some((a) => a.name === 'hidden')
      )
        body = false
      if (['pre', 'textarea', 'script', 'style'].includes(tag)) literal = true
    }
    for (const child of (node.content ?? node).childNodes ?? [])
      walk(child, body, literal, inert || tag === 'template')
    if (tag) structure.push('/')
  }
  walk(parse(bytes.toString('utf8')))
  return {
    text: spaces(text.join(' ')),
    scripts,
    styles,
    hydrationSrc,
    base,
    fingerprint: digest(JSON.stringify(structure)),
  }
}
