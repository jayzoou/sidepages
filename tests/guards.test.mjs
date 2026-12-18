import { test } from 'node:test'
import assert from 'node:assert/strict'
import { serializeProps } from '../dist/core/hydration.js'
import { documentHtml } from '../dist/core/render.js'

test('reject sparse JSON arrays with a non-index property masking the hole', () => {
  const items = new Array(1)
  items['4294967295'] = 'lost'
  assert.throws(() => serializeProps({ items }, '/sample/', 'sample'), /round-trip/)
})
test('HTML validation handles mixed-case preload tokens and embedded whitespace', () => {
  for (const tag of [
    '<link rel="alternate MODULEPRELOAD" href="/x.js">',
    '<link rel="Preload" as="Script" href="/x.js">',
    '<a href="java&#x09;script:void(0)">x</a>',
  ])
    assert.throws(() => documentHtml(tag, [], {}), /Unsupported script/)
})
