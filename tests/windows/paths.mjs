import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, realpathSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createHash } from 'node:crypto'

const { version } = JSON.parse(readFileSync('package.json'))
const archive = resolve('local-pack', 'sidepages-' + version + '.tgz')
// npm can interpret %20 in file URLs literally. Install from the app itself.
export function candidate(app) {
  copyFileSync(archive, join(app, 'candidate.tgz'))
  return 'file:./candidate.tgz'
}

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
  assert.equal(pkg.version, version)
  assert.equal(pkg.integrity, 'sha512-' + createHash('sha512').update(readFileSync(archive)).digest('base64'))
  const dist = join(app, 'node_modules/sidepages/dist')
  const files = readdirSync(dist, { recursive: true }).filter((f) => /\.(js|d\.ts)$/.test(f))
  assert.equal(files.length, 27)
  for (const file of files)
    assert.ok(readFileSync(join(dist, file)).equals(readFileSync(join('dist', file))), file)
  console.log('Checked candidate integrity and all 27 runtime and type files against the maintenance build.')
}
