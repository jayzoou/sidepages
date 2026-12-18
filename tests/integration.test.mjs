import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdir, writeFile, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, help, home, spa } from './fixture.mjs'

test('conflicts and unsupported inputs fail before writing pages', async (t) => {
  for (const [extra, re] of [
    [{ 'src/static-pages/help/index.tsx': 'export default 1' }, /conflict/],
    [{ 'src/static-pages/Help/index.tsx': 'export default 1' }, /conflict/],
    [{ 'public/help/index.html': 'existing' }, /conflict/],
    [{ 'src/static-pages/[slug].tsx': 'export default 1' }, /Dynamic/],
    [{ 'src/static-pages/bad.tsx': 'export default () => <p>{window.name}</p>' }, /bad\.tsx.*window/],
  ]) {
    const site = await fixture(t, { ...help, ...extra }, { mode: 'static' })
    await assert.rejects(site.build(), re)
    assert.ok(!(await readdir(site.root)).some((f) => f.startsWith('.sidepages-')))
  }
})
test('dev watches new files and removes deleted routes', async (t) => {
  const site = await fixture(t, home, { mode: 'static' })
  const server = await site.server(true)
  try {
    const file = join(site.root, 'src/static-pages/extra.tsx')
    async function expectStatus(status) {
      for (let i = 0; i < 40; i++) {
        const r = await fetch(server.origin + '/extra/')
        await r.text()
        if (r.status === status) return
        await new Promise((resolve) => setTimeout(resolve, 75))
      }
      assert.fail('did not observe status ' + status)
    }
    await writeFile(file, 'export default () => <b>extra</b>')
    await expectStatus(200)
    await unlink(file)
    await expectStatus(404)
  } finally {
    await server.close()
  }
})
test('static CSS follows shared React.lazy dependencies without leaking sibling styles', async (t) => {
  const site = await fixture(
    t,
    {
      'src/static-pages/a.tsx': "import './a.css'; export { default } from '../shared'",
      'src/static-pages/b.tsx': "import './b.css'; export { default } from '../shared'",
      'src/static-pages/_skip.tsx': 'throw Error()',
      'src/static-pages/foo.test.tsx': 'throw Error()',
      'src/static-pages/a.css': '.a { color:red }',
      'src/static-pages/b.css': '.b { color:blue }',
      'src/shared.tsx':
        "import { lazy } from 'react'; const Lazy=lazy(()=>import('./Lazy')); export default () => <Lazy/>",
      'src/Lazy.tsx': "import './lazy.css'; export default () => <div>Lazy content</div>",
      'src/lazy.css': '.lazy { color:green }',
    },
    { mode: 'static' },
  )
  await site.build()
  assert.deepEqual(site.builds, ['client', 'ssr'])
  assert.ok(!(await readdir(join(site.root, 'dist'), { recursive: true })).some((f) => /\.[cm]?js$/.test(f)))
  for (const page of ['a', 'b']) {
    const html = await site.read(page + '/index.html')
    assert.match(html, /Lazy content/)
    const urls = [...html.matchAll(/href="\/(.*?\.css)"/g)].map((m) => m[1])
    const css = (await Promise.all(urls.map(site.read))).join('')
    assert.match(css, /\.lazy\b/)
    assert.ok(css.includes('.' + page + '{'), css)
    assert.ok(!css.includes(page === 'a' ? '.b{' : '.a{'), css)
  }
})

test('nested base, Unicode routes, CSS modules, extensionless public assets and HEAD', async (t) => {
  const files = {
    ...spa,
    'src/static-pages/指南.tsx':
      "import s from './guide.module.css'; export default () => <article className={s.guide}>测试</article>",
    'src/static-pages/guide.module.css': ".guide { background-image: url('./logo.svg') }",
    'src/static-pages/logo.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
    'public/health': 'healthy',
  }
  const site = await fixture(t, files, {}, '/site/')
  await site.build()
  for (const dev of [true, false]) {
    const server = await site.server(dev)
    try {
      const get = async (path, options = {}) =>
        fetch(server.origin + '/site/' + path, { redirect: 'manual', ...options })
      const redirect = await get('指南?q=123')
      assert.equal(redirect.status, 308)
      assert.equal(redirect.headers.get('location'), '/site/' + encodeURIComponent('指南') + '/?q=123')
      const res = await get('指南/')
      const body = await res.text()
      assert.equal(res.status, 200, body.slice(0, 200))
      assert.match(body, /测试/)
      const cssPath = body.match(/href="(\/site\/[^"]+\.css)"/)?.[1]
      assert.ok(cssPath, body)
      const css = await (await fetch(server.origin + cssPath, { headers: { accept: 'text/css' } })).text()
      const name = body.match(/class="([^"]+)"/)?.[1]
      assert.ok(name && css.includes(name), body + css)
      assert.match(css, /\/site\/[^)]+\.svg/)
      assert.equal(await (await get('health')).text(), 'healthy')
    } finally {
      await server.close()
    }
  }
})
test('client-only code is never evaluated by the server and identical CSS is emitted once', async (t) => {
  const site = await fixture(t, {
    ...spa,
    'main.tsx': "import './base.css';" + spa['main.tsx'],
    'base.css': 'main { margin:42px }',
    'src/static-pages/help.tsx': "import '../../base.css'; export default ()=><main>Shared CSS</main>",
  })
  await site.build()
  const html = await site.read('help/index.html')
  const spaHtml = await site.read('index.html')
  const css = html.match(/href="([^"]+\.css)"/)?.[1]
  assert.ok(css && spaHtml.includes(css), html + spaHtml)
  assert.equal((await readdir(join(site.root, 'dist/assets'))).filter((f) => f.endsWith('.css')).length, 1)
})
test('preview serves compiled HTML without loading changed page modules', async (t) => {
  const site = await fixture(t, { ...spa, ...home })
  await site.build()
  await writeFile(join(site.root, 'src/static-pages/index.tsx'), "throw Error('preview reloaded source')")
  const server = await site.server(false)
  try {
    assert.match(await (await fetch(server.origin)).text(), /<h1>Home/)
  } finally {
    await server.close()
  }
})
