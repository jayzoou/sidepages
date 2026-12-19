// Exercise the built code in isolated apps. Research rows use the project as
// the app itself so they can probe out-of-range peers without forcing installs.
// The separate package suite tests actual installation and peer constraints.
import { execFileSync } from 'node:child_process'
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
const pkg = JSON.parse(await readFile('package.json', 'utf8'))
const dev = pkg.devDependencies
const rows = [
  ['react', '19.1.2', '8.4.4', '6.3.1'],
  ['vue', '3.5.27', '8.4.4', '6.1.2'],
  ['react', '19.1.2', '8.0.0', '6.0.0'],
  ['vue', '3.5.27', '8.0.0', '6.0.5'],
  ['react', '19.1.2', '7.3.1', '5.1.1'],
  ['vue', '3.5.27', '7.3.1', '6.0.3'],
  ['vue', '3.4.38', '8.4.4', '6.1.2'],
  ['react', '18.3.1', '8.4.4', '6.3.1'],
]
const research = process.argv.includes('--research')
for (const [framework, version, vite, plugin] of rows.slice(0, research ? rows.length : 2)) {
  const id = framework + '@' + version + ' vite@' + vite + ' plugin-' + framework + '@' + plugin
  const root = await mkdtemp(join(tmpdir(), 'sidepages-versions-'))
  const options = { cwd: root, encoding: 'utf8', env: { ...process.env, SIDEPAGES_FRAMEWORK: framework } }
  console.log('Testing', id, process.version)
  try {
    const dependencies = {
      ...pkg.dependencies,
      vite,
      [framework]: version,
      ['@vitejs/plugin-' + framework]: plugin,
      'playwright-core': dev['playwright-core'],
      '@mdx-js/rollup': dev['@mdx-js/rollup'],
      ...(framework === 'react' ? { 'react-dom': version } : {}),
    }
    await writeFile(
      join(root, 'package.json'),
      JSON.stringify({ name: pkg.name, private: true, type: 'module', exports: pkg.exports, dependencies }),
    )
    await cp('dist', join(root, 'dist'), { recursive: true })
    for (const file of [
      'fixture.mjs',
      'matrix.mjs',
      'contract.test.mjs',
      'entries.test.mjs',
      'mdx.test.mjs',
      'cache.test.mjs',
      'interactive.mjs',
    ])
      await cp(join('tests', file), join(root, file))
    execFileSync(
      'npm',
      ['install', '--ignore-scripts', '--no-fund', '--no-audit', '--prefer-offline', '--fetch-retries=1'],
      options,
    )
    const output = execFileSync(
      process.execPath,
      [
        '--test',
        '--test-reporter=spec',
        '--test-concurrency=1',
        'contract.test.mjs',
        'entries.test.mjs',
        'mdx.test.mjs',
        'cache.test.mjs',
        'interactive.mjs',
      ],
      options,
    )
    console.log('PASS', id, output.match(/pass \d+/)?.[0])
  } catch (error) {
    const log = error.stdout || error.message
    const detail = log.split('✖ failing tests:').at(-1).trim()
    console.log('FAIL', id, detail.slice(0, 2200))
    process.exitCode = 1
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  }
}
