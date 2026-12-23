// Diagnostic experiment. A short-path test failure is a measurement, not a passing compatibility test.
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runNpm } from '../../scripts/pack.mjs'
import { directories, verifyPackage } from './paths.mjs'

const framework = process.argv[2]
assert.ok(['react', 'vue'].includes(framework))
const vue = framework === 'vue'
const dirs = directories()
const app = join(dirs.long, framework)
const { devDependencies } = JSON.parse(readFileSync('package.json'))
const names = [
  'vite',
  'typescript',
  '@types/node',
  '@vitejs/plugin-' + framework,
  framework,
  '@mdx-js/rollup',
  'playwright-core',
  ...(vue ? ['vue-router'] : ['react-dom', '@types/react', '@types/react-dom', 'react-router-dom']),
]
const tests = [
  'check-cli.mjs',
  'contract.test.mjs',
  'entries.test.mjs',
  'mdx.test.mjs',
  'cache.test.mjs',
  'compat.test.mjs',
  'hosting.test.mjs',
  'scale.test.mjs',
  'browser.mjs',
  'hydrate.test.mjs',
  'interactive.mjs',
  'budget.mjs',
  ...(vue ? ['vue.mjs'] : []),
]
const changed = ['browser.mjs', 'scale.test.mjs', 'entries.test.mjs']
const before = 'e41420fdd5516764589c98944bdc9e07ac4ced2e'
mkdirSync(join(app, 'tests'), { recursive: true })
const [cli] = JSON.parse(
  runNpm(['pack', './local-pack/cli', '--pack-destination', dirs.long, '--ignore-scripts', '--json'], {
    encoding: 'utf8',
  }),
)
const dependencies = Object.fromEntries(names.map((name) => [name, devDependencies[name]]))
writeFileSync(
  join(app, 'package.json'),
  JSON.stringify({
    private: true,
    type: 'module',
    dependencies: { ...dependencies, sidepages: '1.2.0', 'sidepages-check': 'file:../' + cli.filename },
  }),
)
runNpm(['install', '--ignore-scripts', '--no-audit', '--no-fund', '--prefer-offline'], {
  cwd: app,
  stdio: 'inherit',
})
verifyPackage(app)
for (const file of [...tests, 'fixture.mjs', 'scale-cases.mjs', 'matrix.mjs'])
  cpSync(join('tests', file), join(app, 'tests', file))
cpSync('examples/route-check.json', join(app, 'examples/route-check.json'))
for (const name of [framework + '-hybrid', ...(vue ? [] : ['static-blog'])])
  cpSync('examples/' + name, join(app, 'examples', name), {
    recursive: true,
    filter: (p) => !/(^|[/\\])(node_modules|dist|\.DS_Store)$/.test(p),
  })

function measure(kind, version) {
  // Only these three test files changed. Replay both path spellings without changing dependencies.
  const historical = version === 'original'
  for (const file of changed)
    writeFileSync(
      join(app, 'tests', file),
      historical ? execFileSync('git', ['show', before + ':tests/' + file]) : readFileSync('tests/' + file),
    )
  for (const path of [
    'node_modules/.vite',
    'examples/' + framework + '-hybrid/node_modules',
    'examples/static-blog/node_modules',
  ])
    rmSync(join(app, path), { recursive: true, force: true, maxRetries: 3 })
  const suite = historical && vue ? changed : tests
  const result = spawnSync(
    process.execPath,
    ['--test', '--test-concurrency=1', '--test-reporter=spec', ...suite.map((f) => join('tests', f))],
    {
      cwd: join(dirs[kind], framework),
      env: { ...process.env, NO_COLOR: '1', SIDEPAGES_FRAMEWORK: framework },
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
      timeout: 600000,
    },
  )
  if (result.error) throw result.error
  const log = result.stdout.replace(/\x1b\[[0-9;]*m/g, '')
  const failed = [...log.split('✖ failing tests:')[0].matchAll(/^✖ (.+?) \([\d.]+ms\)/gm)].map((m) => m[1])
  const count = (k) => Number(log.match(new RegExp('ℹ ' + k + ' (\\d+)'))?.[1])
  console.log(
    'REPLAY',
    JSON.stringify({
      framework,
      kind,
      version,
      pass: count('pass'),
      fail: count('fail'),
      skipped: count('skipped'),
      failed,
    }),
  )
  if (result.status) {
    console.log(
      log
        .split(/\r?\n/)
        .filter((s) =>
          /^(✖ |  (AssertionError|Error|page\.|locator\.|TypeError)|.*404 .*@vite\/client|.*Cannot read properties of null)/.test(
            s,
          ),
        )
        .map((s) => s.slice(0, 190))
        .slice(0, 90)
        .join('\n'),
    )
    console.warn(
      '::warning::Observed ' + failed.length + ' failures in ' + framework + ' ' + kind + ' ' + version,
    )
  }
  assert.equal(count('fail'), failed.length, result.stderr.slice(-750))
  assert.equal(count('skipped'), 0)
  assert.equal(count('pass') + failed.length, suite === tests ? (vue ? 88 : 85) : count('tests'))
  assert.equal(result.status, failed.length ? 1 : 0)
  return failed
}
const results = {}
for (const kind of ['short', 'long'])
  for (const version of ['original', 'current']) results[kind + '-' + version] = measure(kind, version)
assert.deepEqual(results['long-current'], [])
