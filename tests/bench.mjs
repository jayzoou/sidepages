import { fork, execFileSync } from 'node:child_process'
import { cpus, totalmem, release } from 'node:os'
import { join } from 'node:path'
import { writeFileSync, appendFileSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { channel } from 'node:diagnostics_channel'
import assert from 'node:assert/strict'

const round = (x) => Math.round(x * 10) / 10
async function worker() {
  const { fixture, ext } = await import('./fixture.mjs')
  const { dynamicFiles, individualFiles, mdxFiles, sharedFiles } = await import('./scale-cases.mjs')
  const { kind, count } = JSON.parse(process.argv[2])
  const cleanup = []
  const dynamic = kind === 'dynamic'
  const fileConfig = kind.startsWith('vue-file') || kind.startsWith('shared-')
  const shared = kind.startsWith('shared-')
  const incremental = kind.endsWith('-incremental')
  const edit = incremental || kind.endsWith('-edit')
  const mdx = kind.startsWith('mdx')
  const options = { mode: 'static', ...(incremental ? { renderCache: 'bench-v1' } : {}) }
  try {
    const site = await fixture(
      { after: (fn) => cleanup.push(fn) },
      (shared ? sharedFiles : mdx ? mdxFiles : dynamic ? dynamicFiles : individualFiles)(count),
      mdx
        ? {
            ...options,
            mdx: true,
            resolvePage: ({ path }) => ({ head: { title: 'Page ' + path.slice(6, -1) } }),
          }
        : options,
    )
    const build = fileConfig ? await fileBuild(site, options) : site.build
    let memory
    let phases = {}
    channel('sidepages:build').subscribe(({ name, ms }) => {
      phases[name] = round(ms)
      memory[name] = Math.ceil(process.memoryUsage.rss() / 1024)
    })
    let renderStats, workerStats
    channel('sidepages:render').subscribe((data) => {
      renderStats = data
    })
    channel('sidepages:worker').subscribe(({ startupMs }) => {
      workerStats.push(round(startupMs))
    })
    let cacheStats
    channel('sidepages:mdx').subscribe((data) => {
      if (data.target === 'ssr') cacheStats = data
    })
    for (const cache of shared
      ? ['cold', 'warm', 'lazy', 'common']
      : edit
        ? ['cold', 'warm', 'edit']
        : ['cold', 'warm']) {
      cacheStats = undefined
      renderStats = undefined
      workerStats = []
      if (cache === 'edit' && !mdx) {
        const file = join(site.root, 'src/static-pages/item-0' + ext)
        writeFileSync(file, readFileSync(file, 'utf8').replace('Page 0', 'Changed 0'))
      }
      if (cache === 'edit' && mdx)
        writeFileSync(
          join(site.root, 'src/static-pages/item-0.mdx'),
          '# Changed 0\n\n**item-0-' + 'y'.repeat(4096) + '**',
        )
      if (cache === 'lazy') writeFileSync(join(site.root, 'src/label.js'), "export const label='changed'")
      if (cache === 'common') {
        const file = join(site.root, 'src/shared.js')
        writeFileSync(file, readFileSync(file, 'utf8').replace('before-', 'after-'))
      }
      memory = {}
      phases = {}
      site.builds.length = 0
      process.send({ start: cache, rssKiB: Math.ceil(process.memoryUsage.rss() / 1024) })
      const start = performance.now()
      await build()
      const ms = round(performance.now() - start)
      const rssKiB = Math.ceil(process.memoryUsage.rss() / 1024)
      if (shared) {
        if (incremental) {
          assert.equal(renderStats.hits + renderStats.misses, count)
          if (cache !== 'lazy') assert.equal(renderStats.hits, cache === 'warm' ? count : 0)
        }
      } else if (incremental) {
        const misses = cache === 'cold' ? count : cache === 'edit' ? 1 : 0
        assert.equal(renderStats.hits, count - misses)
        assert.equal(renderStats.misses, misses)
        if (cache !== 'cold') assert.deepEqual(workerStats, [])
      }
      if (mdx && cacheStats) {
        const misses = cache === 'cold' ? count : cache === 'edit' ? 1 : 0
        assert.equal(cacheStats.hits, count - misses)
        assert.equal(cacheStats.misses, misses)
      }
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
        assert.ok(
          doc.includes(
            '<title>' +
              (dynamic ? 'Article ' : !mdx && cache === 'edit' && i === 0 ? 'Changed ' : 'Page ') +
              i +
              '</title>',
          ),
        )
        if (shared) {
          const branch =
            i % 10 === 0 ? (cache === 'lazy' || cache === 'common' ? 'changed' : 'original') : 'stable'
          assert.ok(doc.includes('<b>' + (cache === 'common' ? 'after-' : 'before-') + branch + '</b>'))
        }
        if (mdx) {
          assert.ok(doc.includes('<h1>' + (cache === 'edit' && i === 0 ? 'Changed ' : 'Note ') + i + '</h1>'))
          assert.ok(doc.includes('<strong>item-' + i + '-' + 'y'.repeat(4096) + '</strong>'))
        }
        assert.doesNotMatch(doc, /NEVER_SERIALIZE|<script|modulepreload/)
      }
      process.send({
        cache,
        cacheStats,
        renderStats,
        workerStats,
        ms,
        phases,
        phaseRssKiB: memory,
        rssKiB,
        html,
        bytes,
        js: 0,
        builds: site.builds,
      })
    }
  } finally {
    for (const fn of cleanup) await fn()
  }
}

// A file config lets every version load its own plugins in the SSR build.
// Use a file for the build counter so the assertions also cover child processes.
async function fileBuild(site, options) {
  const { build } = await import('vite')
  const framework = process.env.SIDEPAGES_FRAMEWORK
  const log = join(site.root, 'calls')
  writeFileSync(
    join(site.root, 'vite.config.mjs'),
    [
      "import adapter from '@vitejs/plugin-" + framework + "'",
      "import pages from 'sidepages/" + framework + "'",
      "import {appendFileSync} from 'node:fs'",
      'export default {plugins:[adapter(),pages(' +
        JSON.stringify(options) +
        "),{name:'counter',config(_,env){appendFileSync(" +
        JSON.stringify(log) +
        ",env.isSsrBuild?'s':'c')}}]}",
    ].join('\n'),
  )
  return async () => {
    writeFileSync(log, '')
    await build({
      root: site.root,
      cacheDir: site.cacheDir,
      logLevel: 'silent',
      build: { assetsInlineLimit: 0 },
    })
    site.builds.push(...[...readFileSync(log, 'utf8')].map((c) => (c === 's' ? 'ssr' : 'client')))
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
        // A fast child may exit before the parent can sample it via ps.
        peak = data.rssKiB
        sample()
        return
      }
      sample()
      save({ ...spec, ...data, peakTreeKiB: Math.max(peak, data.rssKiB) })
      completed++
      cache = null
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      clearInterval(timer)
      if (
        code === 0 &&
        completed ===
          (spec.kind.startsWith('shared-')
            ? 4
            : spec.kind.endsWith('-edit') || spec.kind.endsWith('-incremental')
              ? 3
              : 2)
      )
        resolve()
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
  const kinds = [
    'vue-file-edit',
    'vue-file-incremental',
    'shared-incremental',
    'shared-edit',
    'mdx',
    'mdx-edit',
    'individual-edit',
    'individual-incremental',
    'mdx-incremental',
  ].includes(selectedKind)
    ? [selectedKind]
    : ['dynamic', 'individual'].filter((k) => !selectedKind || k === selectedKind)
  if (selectedKind?.startsWith('vue-file') && selectedFramework !== 'vue')
    throw Error('Use vue for Vue file builds')
  if (!frameworks.length || !kinds.length || process.argv.length > 6)
    throw Error(
      'Optional filters: react|vue followed by dynamic|individual|mdx|mdx-edit|individual-edit|individual-incremental|mdx-incremental|vue-file-edit|vue-file-incremental|shared-edit|shared-incremental',
    )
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
    rss: 'process tree every 100 ms + worker RSS at build boundaries',
    compiler: JSON.parse(readFileSync('node_modules/rolldown/package.json', 'utf8')).version,
    harness: hash(
      ['bench', 'fixture', 'scale-cases']
        .map((name) => readFileSync('tests/' + name + '.mjs', 'utf8'))
        .join(''),
    ),
    compact: hash(readFileSync('scripts/compact.mjs')),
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
