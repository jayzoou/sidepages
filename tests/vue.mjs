import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './fixture.mjs'

test('Vue fails on async setup errors and unsupported teleport targets', async (t) => {
  for (const [source, reason] of [
    [
      `<script setup>await Promise.reject(new Error("broken setup"))</script><template>Oops</template>`,
      /broken setup/,
    ],
    [
      `<template><Teleport to="#modal">Lost</Teleport></template>`,
      /Unsupported static Teleport target: #modal/,
    ],
  ]) {
    const site = await fixture(t, { 'src/static-pages/broken.vue': source }, { mode: 'static' })
    await assert.rejects(site.build(), (error) => {
      assert.match(error.message, /broken\.vue/)
      assert.match(error.message, reason)
      return true
    })
  }
})

test('Vue dev requests get fresh application state, SSR context and head', async (t) => {
  const site = await fixture(
    t,
    {
      'src/pages/[slug].vue': `<script setup>
     import {getCurrentInstance,useSSRContext} from 'vue'
     defineProps(['name'])
     const ctx=useSSRContext()
     const app=getCurrentInstance().appContext.app
     if (ctx.seen || app.seen) throw Error('Shared render')
     ctx.seen=app.seen=true
     await Promise.resolve()
   </script>
   <template><main><Teleport to="head"><title>{{ name }}</title></Teleport>{{name}}</main></template>`,
      'src/pages/[slug].data.ts':
        "export const getStaticPaths=()=>['one','two'].map(name=>({params:{slug:name},props:{name,secret:'HIDDEN'}}))",
    },
    { mode: 'static', dir: 'src/pages' },
  )
  const server = await site.server(true)
  try {
    await Promise.all(
      ['one', 'two', 'one', 'two'].map(async (name) => {
        const res = await fetch(server.origin + '/' + name + '/')
        const body = await res.text()
        assert.equal(res.status, 200, body)
        assert.ok(body.includes('<title>' + name + '</title>'))
        assert.doesNotMatch(body, /HIDDEN/)
        assert.equal(body.match(/<title>/g).length, 1)
      }),
    )
  } finally {
    await server.close()
  }
})
