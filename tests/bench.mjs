import { fork, execFileSync } from 'node:child_process'
import { cpus, totalmem, release } from 'node:os'
import { join } from 'node:path'
import { appendFileSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import assert from 'node:assert/strict'

const round = (x) => Math.round(x * 10) / 10
async function worker() {
  const { fixture } = await import('./fixture.mjs')
  const { dynamicFiles, individualFiles } = await import('./scale-cases.mjs')
  const { kind, count } = JSON.parse(process.argv[2])
  const cleanup = []
  const dynamic = kind === 'dynamic'
  try {
    const site = await fixture(
      { after: (fn) => cleanup.push(fn) },
      (dynamic ? dynamicFiles : individualFiles)(count),
      { mode: 'static' },
    )
    let phases = {}
    channel('sidepages:build').subscribe(({ name, ms }) => {
      phases[name] = round(ms)
    })
    for (const cache of ['cold', 'warm']) {
      phases = {}
      site.builds.length = 0
      process.send({ start: cache })
      const start = performance.now()
      await site.build()
      const ms = round(performance.now() - start)
      assert.deepEqual(site.builds, ['client', 'ssr'])
      const paths = JSON.parse(await site.read('sidepages.json')).pages
      assert.equal(Object.keys(paths).length, count)
      const files = readdirSync(join(site.root, 'dist'), { recursive: true, withFileTypes: true }).filter(
        (f) => f.isFile() && f.name !== '.DS_Store',
      )
      const html = files.filter((f) => f.name.endsWith('.html')).length
      assert.equal(html, count)
      assert.ok(!files.some((f) => /\.[cm]?js$/.test(f.name)))
      const bytes = files.reduce((sum, f) => sum + statSync(join(f.parentPath, f.name)).size, 0)
      for (let i = 0; i < count; i++) {
        const key = (dynamic ? 'blog/' : 'item-') + i + '/'
        assert.equal(paths['/' + key], key + 'index.html')
        const doc = await site.read(key + 'index.html')
        assert.ok(doc.includes((dynamic ? 'post-' : 'item-') + i + '-' + (dynamic ? 'x' : 'y').repeat(4096)))
        assert.ok(doc.includes('<title>' + (dynamic ? 'Article ' : 'Page ') + i + '</title>'))
        assert.doesNotMatch(doc, /NEVER_SERIALIZE|<script|modulepreload/)
      }
      process.send({ cache, ms, phases, html, bytes, js: 0, builds: site.builds })
    }
  } finally {
    for (const fn of cleanup) await fn()
  }
}

function treeRss(pid) {
  const rows = execFileSync('ps', ['-axo', 'pid=,ppid=,rss='], { encoding: 'utf8' })
    .trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/).map(Number))
  const sum = (id) =>
    rows
      .filter((r) => r[1] === id)
      .reduce((s, [child]) => s + sum(child), rows.find((r) => r[0] === id)?.[2] ?? 0)
  return sum(pid)
}
async function pair(spec, save) {
  return new Promise((resolve, reject) => {
    const child = fork(new URL(import.meta.url), [JSON.stringify(spec)], {
      env: { ...process.env, SIDEPAGES_FRAMEWORK: spec.framework },
      timeout: 300000,
    })
    let peak = 0,
      cache = null,
      completed = 0
    const sample = () => {
      if (cache) peak = Math.max(peak, treeRss(child.pid))
    }
    const timer = setInterval(sample, 100)
    child.on('message', (data) => {
      if (data.start) {
        cache = data.start
        peak = 0
        sample()
        return
      }
      sample()
      save({ ...spec, ...data, peakTreeKiB: peak })
      completed++
      cache = null
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      clearInterval(timer)
      if (code === 0 && completed === 2) resolve()
      else {
        save({ ...spec, cache, error: signal || 'exit ' + code })
        reject(Error('Benchmark failed'))
      }
    })
  })
}
async function main() {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
  const sizes = (process.argv[2] || '10,100,1000').split(',').map(Number)
  const repeats = Number(process.argv[3] || 5)
  if (!sizes.every((n) => [10, 100, 1000, 10000].includes(n)) || !Number.isInteger(repeats) || repeats < 1)
    throw Error('Expected sizes 10,100,1000,10000 and a positive repeat count')
  const [selectedFramework, selectedKind] = process.argv.slice(4)
  const frameworks = ['react', 'vue'].filter((f) => !selectedFramework || f === selectedFramework)
  const kinds = ['dynamic', 'individual'].filter((k) => !selectedKind || k === selectedKind)
  if (!frameworks.length || !kinds.length || process.argv.length > 6)
    throw Error('Optional filters: react|vue followed by dynamic|individual')
  mkdirSync('docs/results', { recursive: true })
  const file = 'docs/results/bench-' + Date.now() + '.jsonl'
  const save = (obj) => appendFileSync(file, JSON.stringify(obj) + '\n')
  const hash = (input) => createHash('sha256').update(input).digest('hex')
  const src = readdirSync('src', { recursive: true })
    .filter((f) => f.endsWith('.ts'))
    .sort()
  save({
    version: pkg.version,
    date: new Date(),
    command: ['npm run bench --', sizes.join(','), repeats, selectedFramework, selectedKind]
      .filter(Boolean)
      .join(' '),
    frameworks,
    kinds,
    node: process.version,
    platform: process.platform,
    release: release(),
    arch: process.arch,
    cpu: cpus()[0].model,
    cores: cpus().length,
    ram: totalmem(),
    versions: pkg.devDependencies,
    lock: hash(readFileSync('package-lock.json')),
    source: hash(src.map((f) => f + readFileSync('src/' + f, 'utf8')).join('')),
  })
  console.log(file)
  for (const count of sizes)
    for (const framework of frameworks)
      for (const kind of kinds) {
        console.log(framework, kind, count)
        for (let run = 1; run <= repeats; run++) await pair({ framework, kind, count, run }, save)
      }
}
if (process.send) await worker()
else await main()
