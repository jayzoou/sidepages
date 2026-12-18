import { fixture, framework } from './fixture.mjs'
import { deploymentCases } from './replay.mjs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

// Synthetic sites only. Never copy a workspace or an arbitrary dist directory.
const records = {},
  blobs = {}
for (const { name, files, options, base } of deploymentCases()) {
  const cleanup = []
  if (files['index.html']) {
    files['index.html'] = files['index.html'].replace(
      '<div id="app"></div>',
      `<style>body{margin:10vh auto;padding:2rem;max-width:44rem;background:#eef5f1;color:#193e34;font:18px/1.7 system-ui}main{padding:2rem;background:white;border-radius:1rem}a{color:#14694b}h1{font-size:2rem}</style><main><strong>SidePages 1.0</strong><div id="app"></div><p>这是部署验收用的合成站点。刷新控制台可验证 SPA 回退，帮助页提供静态 HTML。</p><a href="${base}help/">查看帮助页面</a></main>`,
    )
    files['main.tsx'] = files['main.tsx']
      .replace("window.localStorage.getItem('token')", '')
      .replaceAll('App</h1>', '项目控制台</h1>')
      .replace("'App'", "'项目控制台'")
  }
  try {
    const site = await fixture({ after: (fn) => cleanup.push(fn) }, files, options, base)
    await site.build()
    const map = {}
    for (const f of await readdir(join(site.root, 'dist'), { recursive: true, withFileTypes: true })) {
      if (!f.isFile() || f.name === '.DS_Store') continue
      const data = await readFile(join(f.parentPath, f.name))
      const hash = createHash('sha256').update(data).digest('hex')
      blobs[hash] = data.toString('base64')
      const file = join(f.parentPath, f.name).slice(join(site.root, 'dist').length + 1)
      if (!/^(?:[a-zA-Z0-9_.\/-]|指南)+$/.test(file)) throw Error('Unexpected asset: ' + file)
      map[file] = hash
    }
    records[framework + '-' + name] = { map, site: JSON.parse(await site.read('sidepages.json')) }
  } finally {
    for (const fn of cleanup) await fn()
  }
}
await writeFile(process.argv[2], JSON.stringify({ records, blobs }))
