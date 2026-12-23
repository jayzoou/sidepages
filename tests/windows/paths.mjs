import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function directories() {
  const raw = mkdtempSync(join(tmpdir(), 'sidepages-consumer-'))
  const long = realpathSync.native(raw)
  const short = /~\d+/.test(raw)
    ? raw
    : execFileSync('cmd.exe', ['/d', '/c', 'for %I in ("%SP_DIR%") do @echo %~sI'], {
        windowsVerbatimArguments: true,
        env: { ...process.env, SP_DIR: long },
        encoding: 'utf8',
      }).trim()
  assert.match(short, /~\d+/)
  assert.notEqual(short.toLowerCase(), long.toLowerCase())
  assert.equal(realpathSync.native(short), long)
  assert.equal(statSync(short, { bigint: true }).ino, statSync(long, { bigint: true }).ino)
  for (const cwd of [short, long]) {
    const actual = execFileSync(process.execPath, ['-p', 'process.cwd()'], { cwd, encoding: 'utf8' }).trim()
    assert.equal(actual.toLowerCase(), cwd.toLowerCase())
  }
  console.log(
    'PATHS',
    JSON.stringify({ short, long, rawTempAlias: short === raw, node: process.version, arch: process.arch }),
  )
  return { short, long }
}

export function verifyPackage(app) {
  const pkg = JSON.parse(readFileSync(join(app, 'package-lock.json'))).packages['node_modules/sidepages']
  const release = JSON.parse(readFileSync('docs/results/release-1.2.0.json'))
  assert.equal(pkg.version, release.version)
  assert.equal(pkg.integrity, release.integrity)
  const dist = join(app, 'node_modules/sidepages/dist')
  const files = readdirSync(dist, { recursive: true }).filter((f) => /\.(js|d\.ts)$/.test(f))
  assert.equal(files.length, 27)
  for (const file of files)
    assert.ok(readFileSync(join(dist, file)).equals(readFileSync(join('dist', file))), file)
  console.log('Checked npm integrity and all 27 runtime and type files against the maintenance build.')
}
