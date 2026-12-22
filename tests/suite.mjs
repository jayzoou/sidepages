import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'

for (const framework of ['react', 'vue']) {
  const tests = {
    all:
      framework === 'react'
        ? readdirSync('tests').filter((name) => name.endsWith('.test.mjs'))
        : [
            'contract.test.mjs',
            'check.test.mjs',
            'entries.test.mjs',
            'mdx.test.mjs',
            'cache.test.mjs',
            'hosting.test.mjs',
            'hydrate.test.mjs',
            'scale.test.mjs',
            'vue.mjs',
            'compat.test.mjs',
          ],
    browser: ['browser.mjs', 'interactive.mjs', 'budget.mjs', 'check-browser.mjs'],
    scale: ['scale.test.mjs'],
    deploy: ['deploy.mjs'],
    nginx: ['nginx.mjs'],
    paint: ['paint.mjs'],
  }[process.argv[2] || 'all']
  console.log('Testing ' + framework)
  // The optimizer may finish writing after a short-lived dev server closes.
  // Keep its files outside fixture roots and clean up after all child processes exit.
  const cache = mkdtempSync(join(process.cwd(), 'node_modules', '.sidepages-cache-'))
  try {
    execFileSync(
      process.execPath,
      [
        '--test',
        '--test-reporter=spec',
        ...(process.argv.includes('--no-browser') ? ['--test-skip-pattern=MDX hybrid preserves'] : []),
        ...tests.map((name) => 'tests/' + name),
      ],
      {
        stdio: 'inherit',
        env: { ...process.env, SIDEPAGES_FRAMEWORK: framework, SIDEPAGES_TEST_CACHE: cache },
      },
    )
  } finally {
    rmSync(cache, { recursive: true, force: true, maxRetries: 3 })
  }
}
