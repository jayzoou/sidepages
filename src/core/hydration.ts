import type { Adapter } from './render.js'

// Refuse values that JSON silently drops, coerces or serializes using user code.
export function serializeProps(props: Record<string, unknown>, path: string, source: string) {
  const visiting = new Set<object>()
  function visit(value: unknown): void {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return
    if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return
    if (typeof value !== 'object' || visiting.has(value)) throw Error('invalid or cyclic value')
    const array = Array.isArray(value)
    const proto = Object.getPrototypeOf(value)
    if (array ? proto !== Array.prototype : proto !== Object.prototype && proto !== null)
      throw Error('expected plain JSON objects')
    const keys = Reflect.ownKeys(value)
    if (array && keys.length !== value.length + 1) throw Error('sparse or extended array')
    visiting.add(value)
    for (const key of keys) {
      if (array && key === 'length') continue
      const prop = Object.getOwnPropertyDescriptor(value, key)!
      if (
        typeof key !== 'string' ||
        key === '__proto__' ||
        !prop.enumerable ||
        !('value' in prop) ||
        (array && (!/^(0|[1-9]\d*)$/.test(key) || Number(key) >= value.length))
      )
        throw Error('unsupported property')
      visit(prop.value)
    }
    visiting.delete(value)
  }
  try {
    visit(props)
    return JSON.stringify(props).replace(
      /[<>&\u2028\u2029]/g,
      (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'),
    )
  } catch (error) {
    throw Error(
      'Hydration props must round-trip through JSON for ' + path + ' (' + source + '): ' + String(error),
      { cause: error },
    )
  }
}

// Virtual entries contain imports only. Every URL gets its own data in HTML.
export function clientModule(adapter: Adapter, source: string, dev: boolean) {
  // Stop Vite's update at this entry. An unhandled change reloads every SPA tab.
  const page = JSON.stringify(source)
  return `${(dev && adapter.preamble) || ''}
    import Page from ${page}
    ${dev ? `if (import.meta.hot) import.meta.hot.accept(${page}, () => location.reload())` : ''}
    const root=document.getElementById('sidepages-root')
    const props=JSON.parse(root.nextElementSibling.textContent)
    ${adapter.client}`
}
