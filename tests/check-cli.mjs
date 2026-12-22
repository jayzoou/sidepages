// This suite only runs in the isolated package consumer, with the locally packed standalone CLI.
import { test } from 'node:test'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
import { fixture, framework, start } from './fixture.mjs'

test('standalone route checker validates the installed hybrid app including lazy settings', async (t) => {
  const root = join(process.cwd(), 'examples', framework + '-hybrid')
  const config = { root, base: '/site/', logLevel: 'silent' }
  await build(config)
  const server = await start(config)
  t.after(() => server.close())
  const { root: tmp } = await fixture(t, {})
  const file = join(tmp, 'routes.json')
  const sample = await readFile('examples/route-check.json', 'utf8')
  const run = (...args) =>
    promisify(execFile)(process.execPath, [
      'node_modules/sidepages-check/sidepages-check.mjs',
      '--dist',
      join(root, 'dist'),
      '--routes',
      file,
      '--json',
      ...args,
    ])
  await writeFile(file, sample)
  const local = JSON.parse((await run()).stdout)
  assert.ok(local.ok, JSON.stringify(local))
  assert.ok(local.results.every((r) => !r.responses.length))
  assert.ok(local.results[3].entries.length)
  const live = JSON.parse((await run('--origin', server.origin, '--browser')).stdout)
  assert.equal(live.results[1].browser[1].matchesView, true)
  assert.equal(live.results[3].responses[0].scripts.length, 1)
  assert.equal(live.ok, true)
  assert.equal(live.results[3].browser[0].hydration, 'ok')
  assert.ok(['ok', 'revalidated'].includes(live.results[3].browser[1].hydration))
  assert.deepEqual(live.results[1].browser[0].assertions, ['ok', 'ok'])
  assert.ok(live.results[1].styles.length)
  const wrong = {
    url: '/settings',
    expect: 'spa',
    view: {
      assertions: [
        { selector: 'h1', text: '应用设置' },
        { selector: 'main a', text: 'Wrong' },
      ],
      timeoutMs: 1000,
    },
  }
  await writeFile(file, JSON.stringify({ routes: [wrong] }))
  await assert.rejects(run('--origin', server.origin, '--browser', '--screenshots', tmp), (e) => {
    assert.equal(e.code, 1)
    const row = JSON.parse(e.stdout).results[0]
    for (const attempt of row.browser) {
      assert.deepEqual(attempt.assertions, ['ok', 'text'])
      assert.match(attempt.screenshot, /^sidepages-[^/]+\/1-(open|reload)\.png$/)
      assert.equal(readFileSync(join(tmp, attempt.screenshot)).subarray(1, 4).toString(), 'PNG')
    }
    return true
  })
  await writeFile(file, JSON.stringify({ routes: [{ url: '/help?token=secret', expect: 'spa' }] }))
  await assert.rejects(run(), (e) => e.code === 1 && !e.stdout.includes('secret') && !JSON.parse(e.stdout).ok)
  await writeFile(file, JSON.stringify({ routes: [{ url: '/login', expect: 'spaa' }] }))
  await assert.rejects(run(), (e) => e.code === 2 && /Invalid route/.test(e.stderr))
  assert.doesNotMatch(await readFile(join(root, 'dist/sidepages.json'), 'utf8'), /secret|settings/)
})
