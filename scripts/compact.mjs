import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { minifySync } from 'rolldown/utils'

// Preserve public module paths, property names and TypeScript declarations.
for (const name of await readdir('src', { recursive: true })) {
  if (!name.endsWith('.ts')) continue
  const file = join('dist', name.slice(0, -3) + '.js')
  const internal = /^core[\\/]/.test(name)
  const { code, errors } = minifySync(file, await readFile(file, 'utf8'), {
    module: true,
    mangle: { keepNames: !internal },
    compress: { keepNames: { function: !internal, class: true } },
  })
  if (errors.length) throw Error(file + ': ' + errors.map((e) => e.message).join('\n'))
  await writeFile(file, code)
}
