import { execFileSync } from 'node:child_process'
import { copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { runNpm } from '../../scripts/pack.mjs'
import { candidate, directories, verifyPackage } from './paths.mjs'

const dirs = directories()
try {
  const { devDependencies: versions } = JSON.parse(readFileSync('package.json'))
  const names = [
    'react',
    'react-dom',
    'vue',
    'vite',
    '@vitejs/plugin-vue',
    '@vitejs/plugin-react',
    '@mdx-js/rollup',
  ]
  const dependencies = Object.fromEntries(names.map((k) => [k, versions[k]]))
  dependencies.sidepages = candidate(dirs.long)
  writeFileSync(
    join(dirs.long, 'package.json'),
    JSON.stringify({ private: true, type: 'module', dependencies }),
  )
  runNpm(['install', '--no-fund', '--no-audit', '--ignore-scripts', '--prefer-offline'], {
    cwd: dirs.long,
    stdio: 'inherit',
  })
  verifyPackage(dirs.long)
  copyFileSync('tests/windows/worker.mjs', join(dirs.long, 'worker.mjs'))
  for (const cwd of ['short', 'long'])
    for (const root of ['short', 'long']) {
      // Launch a new Node process for each pair, to avoid sharing the module cache.
      execFileSync(process.execPath, ['worker.mjs', cwd, root, dirs[root]], {
        cwd: dirs[cwd],
        stdio: 'inherit',
        timeout: 300000,
      })
    }
} finally {
  rmSync(dirs.long, { recursive: true, force: true, maxRetries: 3 })
}
