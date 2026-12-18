import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fixture, home, help, spa, ext, isVue } from './fixture.mjs'

const dir = 'src/static-pages/'
const article = dir + 'post/[slug]'
const component = isVue
  ? `<script setup>defineProps(['name'])</script><template><article>{{name}}</article></template>`
  : 'export default ({name})=><article>{name}</article>'
const entry = (html) => html.match(/<script type="module" src="([^"]+)"/)?.[1]

test('hydrate true selects static routes only, false and [] leave no client artifacts', async (t) => {
  for (const hydrate of [true, false, []]) {
    const site = await fixture(t, { ...home, ...help }, { mode: 'static', hydrate })
    await site.build()
    const links = []
    for (const file of ['index.html', 'help/index.html', '404.html']) {
      const html = await site.read(file)
      if (hydrate === true && file !== '404.html') {
        assert.ok(entry(html))
        assert.match(html, /<script type="application\/json">\{\}<\/script>/)
        links.push(entry(html))
      } else assert.doesNotMatch(html, /sidepages-root|<script|modulepreload/)
    }
    const files = await readdir(join(site.root, 'dist'), { recursive: true })
    if (hydrate === true) assert.equal(new Set(links).size, 2)
    else assert.ok(!files.some((name) => name.endsWith('.js')))
    assert.deepEqual(site.builds, ['client', 'ssr'])
  }
})
test('hydrate rejects missing concrete URLs, patterns and base-prefixed targets', async (t) => {
  for (const path of [
    '/post/unknown/',
    '/post/[slug]/',
    '/site/post/one/',
    '/post/one',
    '/post/one/?x=2',
    '/dashboard',
    '/404/',
  ]) {
    const site = await fixture(
      t,
      {
        ...spa,
        ...help,
        [article + ext]: component,
        [article + '.data.ts']: "export const getStaticPaths=()=>[{params:{slug:'one'},props:{name:'one'}}]",
      },
      { hydrate: [path] },
      '/site/',
    )
    await assert.rejects(site.build(), /Unknown hydrate target/)
    assert.ok(!(await readdir(site.root)).some((name) => name.startsWith('.sidepages-')))
  }
})

test('one entry per selected template, escaped payload per URL, no loader code or secret in artifacts', async (t) => {
  const text = '</ScRiPt><script>window.pwned=true</script>&\u2028\u2029'
  const site = await fixture(
    t,
    {
      ...spa,
      [dir + 'only-static' + ext]: isVue
        ? '<template><div>STATIC_ONLY</div></template>'
        : 'export default ()=><div>STATIC_ONLY</div>',
      [article + ext]: component,
      [article + '.data.ts']: `
     import {secret} from '../../private'
     import {appendFileSync} from 'node:fs'
     import {join,dirname} from 'node:path'
     import {fileURLToPath} from 'node:url'
     export function getStaticPaths(){
       appendFileSync(join(dirname(fileURLToPath(import.meta.url)),'../../calls'),'1')
       return Array.from({length:100},(_,i)=>({params:{slug:String(i)},props:i%2===0?
       {name:'Page-'+i,items:[null,false,0,{value:${JSON.stringify(text)}}]}:
       {name:'Page-'+i,hidden:secret,unused:new Date()},head:{title:'Title '+i}}))
     }`,
      'src/private.ts': "export const secret='BUILD_ONLY_KEY_922'",
    },
    { hydrate: Array.from({ length: 50 }, (_, i) => '/post/' + i * 2 + '/') },
    '/site/',
  )
  await site.build({ sourcemap: true })
  assert.equal(await readFile(join(site.root, 'calls'), 'utf8'), '1')
  assert.deepEqual(site.builds, ['client', 'ssr'])
  const entries = new Set()
  for (let i = 0; i < 100; i++) {
    const html = await site.read('post/' + i + '/index.html')
    assert.match(html, new RegExp('<article>Page-' + i + '</article>'))
    if (i % 2 === 1) assert.doesNotMatch(html, /sidepages-root|<script|modulepreload/)
    else {
      assert.match(entry(html), /^\/site\/assets\//)
      entries.add(entry(html))
      const payload = html.match(/<script type="application\/json">([\s\S]*?)<\/script>/)[1]
      assert.doesNotMatch(payload, /[<>&\u2028\u2029]/)
      assert.deepEqual(JSON.parse(payload), { name: 'Page-' + i, items: [null, false, 0, { value: text }] })
    }
  }
  assert.equal(entries.size, 1)
  const files = await readdir(join(site.root, 'dist'), { recursive: true, withFileTypes: true })
  for (const file of files.filter((f) => f.isFile())) {
    const content = await readFile(join(file.parentPath, file.name), 'utf8')
    assert.doesNotMatch(content, /BUILD_ONLY_KEY_922|private\.ts|getStaticPaths|\.data\.ts|node:fs/)
    if (!file.name.endsWith('.html')) assert.doesNotMatch(content, /Page-12|window.pwned|STATIC_ONLY/)
  }
})
test('reject lossy JSON props at build time with the page path and source', async (t) => {
  for (const value of [
    'new Date()',
    'new Map()',
    'NaN',
    '-0',
    'Infinity',
    '1n',
    'undefined',
    '()=>42',
    'Symbol()',
    '[,1]',
    '{get value(){return 1}}',
    '(()=>{let v={};v.self=v;return v})()',
  ]) {
    const site = await fixture(
      t,
      { ...home, [dir + 'index.data.ts']: 'export const load=()=>({props:{nested:[' + value + ']}})' },
      { mode: 'static', hydrate: true },
    )
    await assert.rejects(site.build(), /Hydration props.*JSON for \/ .*index\.(vue|tsx)/)
  }
})
test('hydrated component cannot pull data files into client graph', async (t) => {
  const source = isVue
    ? `<script setup>import {load} from './index.data'</script><template>{{ load().props.name }}</template>`
    : `import {load} from './index.data';export default ()=><main>{load().props.name}</main>`
  const site = await fixture(
    t,
    {
      [dir + 'index' + ext]: source,
      [dir + 'index.data.ts']: "export const load=()=>({props:{name:'text'}})",
    },
    { mode: 'static', hydrate: true },
  )
  await assert.rejects(site.build(), /Build-only data module/)
})
