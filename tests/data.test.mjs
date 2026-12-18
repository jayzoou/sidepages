import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readdir, writeFile } from 'node:fs/promises'
import { fixture, spa } from './fixture.mjs'

const pages = 'src/static-pages/'
const post = pages + 'blog/[slug]'
const template =
  'export default function Page({text}) { return <main><title>Default</title><meta name="description" content="Default"/><link rel="canonical" href="/default"/><h1>{text}</h1></main> }'

test('nested dynamic segments with index, shared CSS and a non-rendered draft', async (t) => {
  const root = pages + '[section]/[name]/index'
  const site = await fixture(
    t,
    {
      [root + '.tsx']: "import './shared.css'; export default ({name})=><h2>{name}</h2>",
      [root + '.data.ts']:
        "export const getStaticPaths=()=>['a','b'].map(name=>({params:{section:'docs',name},props:{name}}))",
      [pages + '[section]/[name]/shared.css']: 'h2{color:red}',
      [pages + 'draft/[slug].tsx']: template,
      [pages + 'draft/[slug].data.ts']: 'export const getStaticPaths=()=>[]',
    },
    { mode: 'static' },
  )
  await site.build()
  const siteMap = JSON.parse(await site.read('sidepages.json'))
  assert.equal(Object.keys(siteMap.pages).length, 2)
  for (const name of ['a', 'b']) {
    const html = await site.read('docs/' + name + '/index.html')
    assert.ok(html.includes('<h2>' + name + '</h2>'))
    assert.match(html, /<link rel="stylesheet"/)
  }
})

test('dev refreshes data, imported content and stale paths without a restart', async (t) => {
  const json = 'src/posts.json'
  const data =
    "import slug from '../../posts.json'; export const getStaticPaths=()=>[{params:{slug},props:{text:'Hello '+slug}}]"
  const site = await fixture(
    t,
    { [post + '.tsx']: template, [post + '.data.ts']: data, [json]: '"one"' },
    { mode: 'static' },
  )
  const server = await site.server(true)
  try {
    async function wait(slug, text) {
      let last
      for (let i = 0; i < 50; i++) {
        const response = await fetch(server.origin + '/blog/' + slug + '/')
        last = await response.text()
        if (text ? response.ok && last.includes(text) : response.status === 404) return
        await new Promise((r) => setTimeout(r, 60))
      }
      assert.fail(slug + ' expected ' + text + ' received ' + last?.slice(0, 300))
    }
    await wait('one', 'Hello one')
    await writeFile(join(site.root, json), '"two"')
    await wait('two', 'Hello two')
    await wait('one', null)
    await writeFile(join(site.root, post + '.data.ts'), data.replace('Hello', 'Updated'))
    await wait('two', 'Updated two')
  } finally {
    await server.close()
  }
})

test('reports route conflicts, malformed input and loader failures with source and phase', async (t) => {
  const paths = (rows) => 'export const getStaticPaths=()=>' + JSON.stringify(rows)
  const row = (slug) => ({ params: { slug }, props: { text: 'ok' } })
  for (const [data, reason, extra = {}] of [
    [paths([row('same'), row('same')]), /conflict.*same.*entry 1.*entry 2/],
    [paths([row('foo')]), /conflict.*foo/, { [pages + 'blog/foo.tsx']: template }],
    [paths([row('foo')]), /conflict.*public/, { 'public/blog/foo/index.html': 'existing' }],
    [paths([row('É'), row('E\u0301')]), /conflict/],
    [paths([{ params: {} }]), /entry 1.*params.slug/],
    [paths([{ params: { slug: 'slug', extra: 'x' } }]), /exactly these parameters/],
    [paths([row(1)]), /params.slug/],
    ...['', '..', '.', 'a/b', 'a\\b', '%2f', 'x?y', '#top', ' spaced'].map((x) => [
      paths([row(x)]),
      /entry 1.*path segment/,
    ]),
    [paths([{ params: { slug: 'ok' }, head: { canonical: 'javascript:x' } }]), /canonical/],
    [paths({}), /array of static paths/],
    ['export const load=()=>({})', /exported getStaticPaths/],
    ['export async function getStaticPaths(){throw Error("test failure")}', /getStaticPaths.*test failure/],
  ]) {
    const site = await fixture(
      t,
      { [post + '.tsx']: template, [post + '.data.ts']: data, ...extra },
      { mode: 'static' },
    )
    await assert.rejects(site.build(), (err) => {
      assert.match(err.message, reason)
      assert.ok(err.message.includes('[slug].data.ts'), err.message)
      return true
    })
    assert.ok(!(await readdir(site.root)).some((f) => f.startsWith('.sidepages-')))
  }
})
test('static data modules reject bad output and report loader and URL', async (t) => {
  for (const [code, re] of [
    ["export const load=()=>{throw Error('CMS unavailable')}", /load for \/.*index.data.ts.*CMS unavailable/],
    ['export const load=()=>({props:42})', /props must/],
    ['export const load=()=>({props:{},head:{title:3}})', /Invalid head.title/],
    ['export const getStaticPaths=()=>[]', /exported load/],
  ]) {
    const site = await fixture(
      t,
      { [pages + 'index.tsx']: template, [pages + 'index.data.ts']: code },
      { mode: 'static' },
    )
    await assert.rejects(site.build(), re)
  }
})
test('dynamic entries cannot shadow reserved destinations', async (t) => {
  for (const name of ['api', 'node_modules', '@vite', '__vite_ping']) {
    const site = await fixture(
      t,
      {
        [pages + '[slug].tsx']: template,
        [pages + '[slug].data.ts']: "export const getStaticPaths=()=>[{params:{slug:'" + name + "'}}]",
      },
      { mode: 'static' },
    )
    await assert.rejects(site.build(), /Reserved URL.*slug.*entry 1/)
  }
})
test('existing SPA data modules outside the pages directory still work', async (t) => {
  const site = await fixture(t, {
    ...spa,
    'main.tsx': "import value from './app.data'; console.log(value)",
    'app.data.ts': "export default 'app-data'",
  })
  await site.build()
  assert.match(await site.read('index.html'), /<script/)
})

test('publish images referenced by props and CSS, but not unused server assets', async (t) => {
  const site = await fixture(
    t,
    {
      [pages + 'index.tsx']: "import './site.css';export default ({logo})=><img src={logo}/>",
      [pages + 'index.data.ts']:
        "import logo from './logo.svg';import unused from './unused.svg';export const load=()=>({props:{logo,unused}})",
      [pages + 'site.css']: "body{background-image:url('./bg.svg')}",
      [pages + 'bg.svg']: '<svg id="bg"/>',
      [pages + 'logo.svg']: '<svg id="logo"/>',
      [pages + 'unused.svg']: '<svg id="unused"/>',
    },
    { mode: 'static' },
    '/site/',
  )
  await site.build()
  const files = await readdir(join(site.root, 'dist/assets'))
  const html = await site.read('index.html')
  const logo = files.find((name) => name.startsWith('logo-'))
  assert.ok(logo && html.includes('/site/assets/' + logo))
  assert.ok(files.some((name) => name.startsWith('bg-')))
  assert.ok(!files.some((name) => name.startsWith('unused-')))
})
