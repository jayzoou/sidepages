import { chmod, copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import pkg from '../package.json' with { type: 'json' }
import { rolldown } from 'rolldown'

// Keep the optional CI tool separate from both the published plugin and the site.
const notices = await Promise.all(
  ['LICENSE', 'node_modules/parse5/LICENSE', 'node_modules/entities/LICENSE'].map(
    async (file) => '/*! ' + file + '\n' + (await readFile(file, 'utf8')) + '\n*/',
  ),
)
const bundle = await rolldown({ input: 'scripts/check.mjs', platform: 'node' })
try {
  await bundle.write({
    file: 'local-pack/sidepages-check.mjs',
    format: 'esm',
    minify: true,
    banner: '#!/usr/bin/env node\n' + notices.join('\n'),
  })
} finally {
  await bundle.close()
}

const dir = 'local-pack/cli'
const file = 'sidepages-check.mjs'
await mkdir(dir, { recursive: true })
await chmod('local-pack/' + file, 0o755)
await copyFile('local-pack/' + file, dir + '/' + file)
await copyFile('LICENSE', dir + '/LICENSE')
await copyFile('scripts/check/README.md', dir + '/README.md')
const manifest = {
  name: 'sidepages-check',
  version: pkg.version,
  private: true,
  type: 'module',
  description: 'Check protected SPA routes and deployed pages against a SidePages build.',
  license: pkg.license,
  engines: pkg.engines,
  repository: pkg.repository,
  bin: { 'sidepages-check': file },
  files: [file],
}
await writeFile(dir + '/package.json', JSON.stringify(manifest, null, 2) + '\n')
