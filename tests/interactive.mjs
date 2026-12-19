import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { fixture, ext, isVue, spa } from './fixture.mjs'

const pageSource = isVue
  ? `<script setup lang="ts">
 import {ref,onMounted,useId} from 'vue'
 const props=defineProps<{start:number,label:string}>()
 const count=ref(props.start)
 const id=useId()
 onMounted(()=>{window.mounts=(window.mounts||0)+1})
 </script>
 <template><main><button :id="id" @click="count++">{{count}}</button><p>{{label}}</p></main></template>
 <style scoped>button{padding:13px}</style>`
  : `
 import {useState,useEffect,useId} from 'react'
 import './page.css'
 export default function Page({start,label}){
   const [count,set]=useState(start)
   const id=useId()
   useEffect(()=>{window.mounts=(window.mounts||0)+1},[])
   return <main><button id={id} onClick={()=>set(count+1)}>{count}</button><p>{label}</p></main>
 }`
const label = '</script><script>window.pwned=true</script> & 你好'
const pages = {
  ['src/static-pages/[slug]' + ext]: pageSource,
  'src/static-pages/page.css': 'button{padding:13px}',
  'src/static-pages/[slug].data.ts': `export const getStaticPaths=()=>['one','two','three'].map((slug,start)=>({params:{slug},props:{start,label:${JSON.stringify(label)}},head:{title:slug}}))`,
  ['src/static-pages/other' + ext]: isVue
    ? '<template><p>OTHER_TEMPLATE_ONLY</p></template>'
    : 'export default ()=><p>OTHER_TEMPLATE_ONLY</p>',
}
for (const pure of [true, false])
  test(
    'G08: one mount, stable DOM and isolated scripts in ' + (pure ? 'static' : 'hybrid') + ' mode',
    async (t) => {
      const site = await fixture(
        t,
        pure ? pages : { ...spa, ...pages },
        { mode: pure ? 'static' : 'hybrid', hydrate: ['/one/', '/three/', '/other/'] },
        '/site/',
      )
      const browser = await chromium.launch()
      try {
        for (const dev of [true, false]) {
          if (!dev) await site.build()
          const server = await site.server(dev)
          try {
            for (const [i, slug] of ['one', 'two', 'three'].entries()) {
              const errors = [],
                scripts = []
              const p = await browser.newPage()
              p.setDefaultTimeout(6000)
              p.on('pageerror', (error) => errors.push(error.message))
              p.on('console', (message) => {
                if (['warning', 'error'].includes(message.type())) errors.push(message.text())
              })
              p.on('response', (res) => {
                if (res.status() >= 400) errors.push(res.url())
                if (res.request().resourceType() === 'script') scripts.push(res)
              })
              const url = server.origin + '/site/' + slug + '/'
              const response = await p.goto(url)
              assert.equal(response.status(), 200)
              const html = await response.text()
              assert.equal(await p.title(), slug)
              assert.equal(await p.locator('p').textContent(), label)
              const button = p.locator('button')
              assert.equal(await button.innerText(), String(i))
              assert.equal(await button.evaluate((b) => getComputedStyle(b).padding), '13px')
              assert.ok(html.includes('id="' + (await button.getAttribute('id')) + '"'))
              assert.equal(await p.evaluate(() => window.pwned), undefined)
              if (slug === 'two') {
                assert.doesNotMatch(html, /sidepages-root|application\/json/)
                assert.equal(await p.evaluate(() => window.mounts), undefined)
                if (!dev) assert.deepEqual(scripts, [])
              } else {
                assert.deepEqual(errors, [])
                await p.waitForFunction(() => window.mounts === 1)
                await button.click()
                assert.equal(await button.innerText(), String(i + 1))
                assert.equal(await p.evaluate(() => window.mounts), 1)
                if (!dev)
                  for (const script of scripts)
                    assert.doesNotMatch(await script.text(), /OTHER_TEMPLATE_ONLY|localStorage\.getItem/)
                const reader = await browser.newPage({ javaScriptEnabled: false })
                await reader.goto(url)
                assert.equal(await reader.locator('button').innerText(), String(i))
                await reader.close()
              }
              assert.deepEqual(errors, [])
              await p.close()
            }
          } finally {
            await server.close()
          }
        }
      } finally {
        await browser.close()
      }
    },
  )

test('explicit entries keep the viewport, wrapper and interactivity after hydration', async (t) => {
  const source = 'pages/Index' + ext
  const viewport = '<meta name="viewport" content="width=device-width, viewport-fit=cover" />'
  const site = await fixture(
    t,
    {
      ...spa,
      [source]: isVue
        ? `<script setup>import {ref} from 'vue';const n=ref(0)</script><template><main><Teleport to="head">${viewport}</Teleport><button @click="n++">{{n}}</button></main></template>`
        : `import {useState} from 'react';export default function Page(){const [n,set]=useState(0);return <main>${viewport}<button onClick={()=>set(n+1)}>{n}</button></main>}`,
      'wrap.js': isVue
        ? "import {h} from 'vue';export default ({Page,path})=>({render:()=>h('section',{title:path},[h(Page)])})"
        : "import {createElement as h} from 'react';export default ({Page,path})=>()=>h('section',{title:path},h(Page))",
    },
    { entries: () => [{ path: '/example/', source, wrap: 'wrap.js' }], hydrate: true },
    '/site/',
  )
  const browser = await chromium.launch()
  t.after(() => browser.close())
  for (const dev of [true, false]) {
    if (!dev) await site.build()
    const server = await site.server(dev)
    const page = await browser.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (['warning', 'error'].includes(m.type())) errors.push(m.text())
    })
    page.on('response', (r) => {
      if (r.status() >= 400) errors.push(r.url())
    })
    try {
      const res = await page.goto(server.origin + '/site/example/')
      assert.equal(res.status(), 200)
      assert.match(await res.text(), /title="\/example\/"/)
      await page.locator('button').click({ timeout: 5000 })
      assert.deepEqual(errors, [])
      assert.equal(await page.locator('button').innerText(), '1')
      assert.equal(await page.locator('meta[name="viewport"]').count(), 1)
      assert.match(await page.locator('meta[name="viewport"]').getAttribute('content'), /viewport-fit=cover/)
    } finally {
      await page.close()
      await server.close()
    }
  }
})
