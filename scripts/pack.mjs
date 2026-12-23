import { execFileSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'

// Invoke npm through Node on Windows, without a shell or a .cmd subprocess.
export function runNpm(args, options) {
  if (process.platform !== 'win32') return execFileSync('npm', args, options)
  const cli = process.env.npm_execpath || join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')
  return execFileSync(process.execPath, [cli, ...args], options)
}

const migrations = {
  'docs/en/migration.md': [
    '## From 0.5',
    '## Upgrading an older Vite app',
    'Full instructions for earlier versions',
  ],
  'docs/zh-CN/migration.md': ['## 从 0.5 升级', '## 从旧版 Vite 项目升级', '早期版本的完整迁移步骤'],
}

function forPackage(file, source, version) {
  source = source.replaceAll('\r\n', '\n')
  const full = 'https://github.com/jayzoou/sidepages/blob/v' + version + '/' + file
  if (file === 'CHANGELOG.md') {
    const fourth = [...source.matchAll(/^## \d+\.\d+\.\d+\b/gm)][3]
    if (!fourth) return source
    return source.slice(0, fourth.index).trimEnd() + '\n\n[Earlier releases · 早期版本](' + full + ')\n'
  }
  const [from, to, label] = migrations[file]
  const start = source.indexOf(from + '\n')
  const end = source.indexOf(to + '\n')
  if (start < 0 || end <= start) throw Error('Review migration section boundaries in ' + file)
  return source.slice(0, start) + '[' + label + '](' + full + ')\n\n' + source.slice(end)
}

// npm decides which files are publishable. Only change the three Markdown copies
// in a disposable directory, including on failure or concurrent builds.
export async function packPlugin(destination) {
  const stage = await mkdtemp(join(tmpdir(), 'sidepages-pack-'))
  const pack = (cwd, ...args) =>
    JSON.parse(runNpm(['pack', '--ignore-scripts', '--json', ...args], { cwd, encoding: 'utf8' }))[0]
  try {
    const source = pack(process.cwd(), '--dry-run')
    for (const { path } of source.files) {
      const target = join(stage, path)
      await mkdir(dirname(target), { recursive: true })
      if (path === 'CHANGELOG.md' || Object.hasOwn(migrations, path)) {
        await writeFile(target, forPackage(path, await readFile(path, 'utf8'), source.version))
      } else await copyFile(path, target)
    }
    const result = pack(stage)
    if (result.size > 50 * 1024) throw Error('Plugin archive exceeds 50 KiB: ' + result.size + ' bytes')
    if (result.size >= 48 * 1024)
      console.warn('Plugin archive reached 48 KiB. Remaining budget: ' + (50 * 1024 - result.size) + ' bytes')
    await copyFile(join(stage, result.filename), join(destination, result.filename))
    return result
  } finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 3 })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runNpm(['run', 'build'], { stdio: 'inherit' })
  await mkdir('local-pack', { recursive: true })
  const pack = await packPlugin('local-pack')
  console.log(join('local-pack', pack.filename), pack.size, 'bytes')
}
