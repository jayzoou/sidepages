import { readFile } from 'node:fs/promises'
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
    banner: notices.join('\n'),
  })
} finally {
  await bundle.close()
}
