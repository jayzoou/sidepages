import { test } from 'node:test'
import assert from 'node:assert/strict'
import { win32 } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { inside } from '../dist/core/paths.js'

test('Windows drive letters, UNC shares and parent directories', () => {
  for (const [root, file, expected] of [
    ['C:/app', 'c:\\app\\docs\\Index.mdx', true],
    ['C:/app', 'C:/app/../other', false],
    ['C:/app', 'C:/app2/page', false],
    ['C:/app', 'D:/app/index', false],
    ['C:/app', 'C:/app', false],
    ['//server/site/app', '//server/site/app/文章', true],
    ['//server/site/app', '//server/other/app/index', false],
    ['//server/site/app', '//else/site/app/index', false],
  ])
    assert.equal(inside(root, file, win32), expected, file)
})
test('Windows file URL round trip for SSR chunks and page keys', () => {
  for (const filename of ['C:\\站 点\\编译#1\\page.mjs', '\\\\server\\share\\a b\\used.mjs']) {
    const url = pathToFileURL(filename, { windows: true })
    url.searchParams.set('sidepages', '42')
    assert.equal(fileURLToPath(url, { windows: true }), filename)
  }
})
