import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'

// Exercise the archived and current workers intact. The first page records
// its own module evaluation time using Node's process-wide performance clock.
assert.ok(process.argv[2], 'Pass the extracted rc.1 project with dependencies installed')
const previous = resolve(process.argv[2])
const current = process.cwd()
const load = async (root) => {
  const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))
  const { isolatedBatch } = await import(pathToFileURL(join(root, 'dist/core/batch.js')).href)
  return { version: pkg.version, isolatedBatch }
}
const baseline = await load(previous)
const candidate = await load(current)
assert.equal(baseline.version, '1.1.0-rc.1')
const compiled = await mkdtemp(join(tmpdir(), 'sidepages-startup-'))
const names = new Set(Array.from({ length: 10000 }, (_, i) => 'page' + i + '.mjs'))
names.add('shared.mjs')
const entry = 'page0.mjs'
const jobs = [{ entry, source: entry, props: {}, path: '/', tracked: false }]
try {
  await writeFile(
    join(compiled, entry),
    "import './shared.mjs';const ready=performance.now();export default ()=> 'ready-'+ready",
  )
  await writeFile(join(compiled, 'shared.mjs'), 'export const shared=true')
  for (const runtime of ['react', 'vue']) {
    for (let run = 1; run <= 10; run++) {
      for (const version of run % 2 ? [baseline, candidate] : [candidate, baseline]) {
        const connected = version === baseline ? names : true
        const start = performance.now()
        const [result] = await version.isolatedBatch({ runtime, compiled, jobs, connected })
        const elapsed = Number(result.markup.match(/ready-([\d.]+)/)[1]) - start
        assert.ok(Number.isFinite(elapsed) && elapsed > 0)
        console.log(
          JSON.stringify({
            version: version.version,
            runtime,
            run,
            node: process.version,
            platform: process.platform,
            arch: process.arch,
            firstModuleMs: Math.round(elapsed * 10) / 10,
          }),
        )
      }
    }
  }
} finally {
  await rm(compiled, { recursive: true, force: true })
}
