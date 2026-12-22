import { createHash } from 'node:crypto'
import { parse } from 'parse5'

export const digest = (data) => createHash('sha256').update(data).digest('hex')
export const spaces = (value) => value.replace(/\s+/g, ' ').trim()

// Compare parsed documents, not keyword matches in source or script payloads.
// Ignore comments, attribute order and ordinary formatting whitespace.
export function documentInfo(bytes) {
  const text = []
  const scripts = []
  const structure = []
  function walk(node, body = false, literal = false) {
    const tag = node.tagName
    if (node.nodeName === '#text') {
      const value = literal ? node.value : spaces(node.value)
      if (value) structure.push(['text', value])
      if (body) text.push(node.value)
      return
    }
    if (tag) {
      const attrs = node.attrs.map(({ name, prefix, value }) => [prefix, name, value]).sort()
      structure.push([tag, attrs])
      if (
        tag === 'script' &&
        !node.attrs.some((a) => a.name === 'type' && /^application\/(ld\+)?json$/i.test(a.value.trim()))
      ) {
        const src = node.attrs.find((a) => a.name === 'src')?.value
        scripts.push(src ?? 'inline:' + digest(node.childNodes.map((n) => n.value).join('')))
      }
      if (tag === 'body') body = true
      if (
        ['script', 'style', 'template', 'noscript'].includes(tag) ||
        node.attrs.some((a) => a.name === 'hidden')
      )
        body = false
      if (['pre', 'textarea', 'script', 'style'].includes(tag)) literal = true
    }
    for (const child of (node.content ?? node).childNodes ?? []) walk(child, body, literal)
    if (tag) structure.push('/')
  }
  walk(parse(bytes.toString('utf8')))
  return { text: spaces(text.join(' ')), scripts, fingerprint: digest(JSON.stringify(structure)) }
}
