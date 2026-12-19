import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { serialize } from 'node:v8'
import type { bundle } from './build.js'

process.once('message', async (input: Parameters<typeof bundle>[0]) => {
  try {
    // Accept large requests before loading Vite so the client can prepare its output.
    const { bundle } = await import('./build.js')
    const result = await bundle(input)
    await writeFile(join(input.config.build!.outDir!, 'output.bin'), serialize(result), {
      flag: 'wx',
      mode: 0o600,
    })
    process.exit(0)
  } catch (error) {
    process.send!(new Error(String(error)), () => process.exit(1))
  }
})
