import assert from 'node:assert/strict'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  rmSync,
  mkdtempSync,
  realpathSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { stripVTControlCharacters } from 'node:util'
import { chromium } from 'playwright-core'
import { runNpm } from '../../scripts/pack.mjs'
import { candidate, directories, verifyPackage } from './paths.mjs'
import { exercise } from './visit.mjs'

// Only public, pinned application sources. Never run their install hooks or deployment scripts.
const framework = process.argv[2]
assert.ok(['react', 'vue'].includes(framework))
const vue = framework === 'vue'
const windows = process.platform === 'win32'
const dirs = windows
  ? directories()
  : { long: mkdtempSync(join(realpathSync.native(tmpdir()), 'sidepages-control-')) }
const app = join(dirs.long, framework)
const root = vue ? app : join(app, 'playground')
const config = join(root, 'vite.config.ts')
const dist = join(root, 'dist')
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
const [source, digest, deps] = vue
  ? [
      'Pixmori/TubeSavely-Web/tar.gz/1490e8204852fd218e2de390e155f0ec9887e4c4',
      'dc4ffa1aa5c5b9eb8f8f53a992ec6dac7d13cc0d135777a72a4b66c4d579077f',
      {
        vue: '3.5.46',
        '@vitejs/plugin-vue': '6.0.11',
        '@headlessui/vue': '1.7.23',
        '@iconify/vue': '5.0.5',
        axios: '1.21.1',
        pinia: '4.1.0',
        'vue-router': '5.6.0',
      },
    ]
  : [
      'senthilkumar979/useThisHook/tar.gz/d21a05d87f76ea1636a980c9afa5dddc9c23e8d3',
      '650f7880805f4e2d9ae5106b13325e85d76df4eb6241d75e57758454c8cde772',
      {
        react: '19.3.0',
        'react-dom': '19.3.0',
        '@vitejs/plugin-react': '6.2.1',
        '@fingerprint/react': '3.2.0',
        '@vercel/analytics': '2.0.1',
        '@vercel/speed-insights': '2.0.0',
        'framer-motion': '13.4.0',
        'goey-toast': '0.5.0',
      },
    ]
const tailwind = vue ? '4.3.5' : '4.3.3'
const dependencies = {
  ...deps,
  tailwindcss: tailwind,
  '@tailwindcss/vite': tailwind,
  vite: '8.4.4',
  '@mdx-js/rollup': '3.1.0',
}
console.log('SOURCE', source, digest)
const archive = join(dirs.long, 'source.tgz')
execFileSync(windows ? 'curl.exe' : 'curl', [
  '--fail',
  '--silent',
  '--show-error',
  '--retry',
  '2',
  '--max-time',
  '60',
  '--output',
  archive,
  'https://codeload.github.com/' + source,
])
assert.equal(hash(readFileSync(archive)), digest)
mkdirSync(app)
execFileSync('tar', ['-xzf', archive, '--strip-components=1', '-C', app])
dependencies.sidepages = candidate(app)
const pkg = JSON.parse(readFileSync(join(app, 'package.json')))
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify({
    name: pkg.name,
    version: pkg.version,
    private: true,
    type: pkg.type,
    dependencies,
    scripts: {
      probe: 'node -p "process.cwd()"',
      bundle: vue ? 'vite build' : 'vite build --config playground/vite.config.ts',
    },
  }),
)
rmSync(join(app, 'package-lock.json'), { force: true })
runNpm(['install', '--no-fund', '--no-audit', '--ignore-scripts', '--prefer-online'], {
  cwd: app,
  stdio: 'inherit',
})
verifyPackage(app)
const original = readFileSync(config, 'utf8')
const plugin =
  "import pages from 'sidepages/" +
  framework +
  "'\n" +
  original.replace(framework + '(),', framework + '(), pages({hydrate:true}),')
assert.match(plugin, /pages\(\{hydrate:true/)
const added = join(root, 'src/static-pages')
const counter = vue
  ? '<script setup>import {ref} from "vue"; const n=ref(0)</script><template><button @click="n++">Clicks {{ n }}</button></template>'
  : 'import {useState} from "react"; export default function Counter(){const [n,set]=useState(0);return <button onClick={()=>set(n+1)}>Clicks {n}</button>}'
const args = vue ? [] : ['--config', 'playground/vite.config.ts']
const cli = 'node_modules/vite/bin/vite.js'
const env = { ...process.env, NO_COLOR: '1' }
const browser = await chromium.launch()
const results = []
function jsDigest() {
  const names = readdirSync(dist, { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .sort()
  return hash(Buffer.concat(names.map((file) => readFileSync(join(dist, file)))))
}
// Observe the modules actually included, in a separate build. Compare the JS against
// the uninstrumented build so the observer itself cannot explain a difference.
function graph(cwd, source, dedupe = false) {
  const observer = [
    '{name:"observe-runtime",generateBundle(_,bundle){',
    'const ids = Object.values(bundle).flatMap(chunk => Object.keys(chunk.modules||{}))',
    'const paths=ids.map(id=>id.split(String.fromCharCode(92)).join("/")).filter(id=>id.endsWith("/react/cjs/react.production.js")||id.endsWith("/react-dom/cjs/react-dom-client.production.js"))',
    'console.log("RUNTIME_IDS "+JSON.stringify([...new Set(paths)]))',
    '}}',
  ].join('\n')
  let input = source.replace('plugins: [', 'plugins: [' + observer + ',')
  if (dedupe) input = input.replace('resolve: {', 'resolve: {dedupe:["react","react-dom"],')
  writeFileSync(config, input)
  rmSync(dist, { recursive: true, force: true, maxRetries: 3 })
  const run = spawnSync(process.execPath, [cli, 'build', ...args], {
    cwd,
    env,
    encoding: 'utf8',
    timeout: 90000,
  })
  if (run.status !== 0) throw Error(run.stderr.slice(0, 470))
  const ids = run.stdout
    .split(/\r?\n/)
    .filter((s) => s.startsWith('RUNTIME_IDS '))
    .flatMap((s) => JSON.parse(s.slice(12)))
  return { ids, js: jsDigest() }
}
const warned = (log) =>
  log.includes('[sidepages] Windows 8.3 short path') && log.includes('realpathSync.native')
async function serve(cwd, mode, dev) {
  const child = spawn(
    process.execPath,
    [cli, ...(dev ? [] : ['preview']), ...args, '--host', '127.0.0.1', '--port', '0'],
    { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  const done = once(child, 'exit')
  let log = ''
  const append = (data) => {
    log += stripVTControlCharacters(data.toString())
  }
  child.stderr.on('data', append)
  child.stdout.on('data', append)
  let timer
  try {
    const origin = await new Promise((resolve, reject) => {
      const fail = () => reject(Error('Vite startup failed: ' + log.slice(-620)))
      child.once('error', reject)
      child.once('exit', fail)
      timer = setTimeout(fail, 30000)
      child.stdout.on('data', () => {
        const url = log.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0]
        if (url) resolve(url)
      })
    })
    const row = await exercise({
      browser,
      origin,
      root,
      dev,
      vue,
      hybrid: mode === 'hybrid',
      mdx: mode === 'mdx',
    })
    return { ...row, warned: warned(log) }
  } catch (e) {
    return { warned: warned(log), error: e.message.slice(0, 450), server: log.slice(-500) }
  } finally {
    clearTimeout(timer)
    child.kill()
    await done
  }
}
try {
  for (const [kind, base] of Object.entries(dirs)) {
    const cwd = join(base, framework)
    const identity = execFileSync(
      process.execPath,
      [
        '-e',
        [
          "const fs=require('node:fs'),path=require('node:path'),req=require('node:module').createRequire",
          'const cwd=process.cwd(),real=fs.realpathSync.native(cwd)',
          "const load=d=>req(path.join(d,'package.json'))('" + framework + "')",
          'console.log(JSON.stringify({cwd,real,sameInstance:load(cwd)===load(real)}))',
        ].join('\n'),
      ],
      { cwd, encoding: 'utf8' },
    )
    const npmCwd = runNpm(['run', '--silent', 'probe'], { cwd, encoding: 'utf8' }).trim()
    console.log('IDENTITY', kind, JSON.stringify({ ...JSON.parse(identity), npmCwd }))
    assert.equal(JSON.parse(identity).cwd.toLowerCase(), cwd.toLowerCase())
    assert.equal(realpathSync.native(cwd), realpathSync.native(app))
    for (const mode of ['plain', 'idle', 'hybrid', ...(kind === 'long' ? ['mdx'] : [])]) {
      writeFileSync(
        config,
        mode === 'plain'
          ? original
          : mode === 'mdx'
            ? plugin.replace('hydrate:true', 'hydrate:true,mdx:true')
            : plugin,
      )
      if (mode === 'mdx') {
        mkdirSync(added)
        writeFileSync(join(added, vue ? '_counter.vue' : '_counter.tsx'), counter)
        writeFileSync(
          join(added, 'edits.mdx'),
          "import Counter from './_counter" + (vue ? '.vue' : '.tsx') + "'\n\n# Revision 0\n\n<Counter />",
        )
      }
      if (mode === 'hybrid') {
        mkdirSync(added)
        writeFileSync(join(added, vue ? 'probe.vue' : 'probe.tsx'), counter)
      }
      for (const path of [dist, join(app, 'node_modules/.vite'), join(root, 'node_modules/.vite')])
        rmSync(path, { recursive: true, force: true, maxRetries: 3 })
      const row = { framework, kind, mode }
      results.push(row)
      row.dev = await serve(cwd, mode, true)
      const build = spawnSync(process.execPath, [cli, 'build', ...args], {
        cwd,
        env,
        encoding: 'utf8',
        timeout: 90000,
      })
      if (build.error) throw build.error
      row.build = build.status === 0
      row.buildWarning = warned(stripVTControlCharacters(build.stdout + build.stderr))
      if (row.build) {
        row.index = hash(readFileSync(join(dist, 'index.html')))
        row.js = jsDigest()
        row.preview = await serve(cwd, mode, false)
        if (windows && ['plain', 'hybrid'].includes(mode)) {
          const other = kind === 'long' ? 'short' : 'long'
          row.cross = await serve(join(dirs[other], framework), mode, false)
          assert.equal(jsDigest(), row.js)
        }
      } else {
        const error = stripVTControlCharacters(build.stderr + build.stdout)
        row.error = error.slice(0, 700)
      }
      if (kind === 'short') {
        rmSync(dist, { recursive: true, force: true, maxRetries: 3 })
        try {
          runNpm(['run', '--silent', 'bundle'], { cwd, stdio: 'pipe', timeout: 90000 })
          row.npmBuild = hash(readFileSync(join(dist, 'index.html')))
          row.npmJs = jsDigest()
        } catch (error) {
          row.npmBuild = false
          row.npmError = stripVTControlCharacters(String(error.stderr)).slice(0, 440)
        }
      }
      if (!vue && row.build && ['plain', 'hybrid'].includes(mode)) {
        const source = mode === 'plain' ? original : plugin
        row.graph = graph(cwd, source)
        if (kind === 'short' && mode === 'hybrid') {
          row.dedupe = graph(cwd, source, true)
          row.dedupe.preview = await serve(cwd, mode, false)
          row.dedupe.dev = await serve(cwd, mode, true)
        }
      }
      console.log('PROJECT', JSON.stringify(row))
      if (!row.dev.ok || !row.preview?.ok)
        console.warn('::warning::' + [framework, kind, mode, 'had failures'].join(' '))
      if (mode === 'hybrid' || mode === 'mdx') rmSync(added, { recursive: true, force: true, maxRetries: 3 })
    }
  }
} finally {
  await browser.close()
  rmSync(dirs.long, { recursive: true, force: true, maxRetries: 3 })
}
assert.equal(results.length, windows ? 7 : 4)
assert.ok(
  results.filter((r) => r.kind === 'long').every((r) => r.dev.ok && r.preview?.ok),
  'Canonical path must pass',
)

for (const row of results) {
  const expected = row.kind === 'short' && row.mode !== 'plain'
  const label = [row.framework, row.kind, row.mode].join(' ')
  assert.equal(row.dev.warned, expected, label + ' dev diagnostic')
  assert.equal(row.buildWarning, expected, label + ' build diagnostic')
  if (row.build) assert.equal(row.preview.warned, expected, label + ' preview diagnostic')
  if (row.cross)
    assert.equal(
      row.cross.warned,
      row.kind === 'long' && row.mode === 'hybrid',
      label + ' preview in opposite directory',
    )
  const baseline = results.find((r) => r.kind === row.kind && r.mode === 'plain')
  if (baseline.dev.ok) assert.ok(row.dev.ok, label + ' dev regression')
  if (baseline.build) assert.ok(row.build, label + ' build regression')
  if (baseline.preview?.ok) assert.ok(row.preview?.ok, label + ' preview regression')
}
