import { isVue, ext } from './fixture.mjs'
export function dynamicFiles(count) {
  const base = 'src/static-pages/blog/[slug]'
  return {
    [base + '.data.ts']: `
      let calls=0
      export function getStaticPaths(){
        if(++calls!==1) throw Error("duplicate enumeration")
        return Array.from({length:${count}},(_,i)=>({
          params:{slug:String(i)},props:{text:'post-'+i+'-'+'x'.repeat(4096),privateValue:'NEVER_SERIALIZE'},
          head:{title:'Article '+i}
        }))
      }`,
    [base + ext]: isVue
      ? `<script>let renders=0</script>
      <script setup>
      import './shared.css'
      import {useSSRContext} from 'vue'
      defineProps(['text'])
      const context = useSSRContext()
      if (++renders !== 1 || context.seen) throw Error("state leaked between pages")
      context.seen=true
      </script><template><article>{{ text }}</article></template>`
      : `
      import './shared.css'
      let renders=0
      export default function Page({text}){
        if(++renders!==1) throw Error("state leaked between pages")
        return <article>{text}</article>
      }`,
    'src/static-pages/blog/shared.css': 'article{color:teal}',
  }
}
export function individualFiles(pages) {
  const files = {
    'src/shared.css': 'article{color:teal}',
    ['src/Layout' + ext]: isVue
      ? `<script setup>import './shared.css'</script><template><article><slot/></article></template>`
      : "import './shared.css'; export default function Layout({children}){return <article>{children}</article>}",
  }
  for (let i = 0; i < pages; i++) {
    files['src/static-pages/item-' + i + ext] = isVue
      ? `<script setup>import Layout from '../Layout.vue'</script>
      <template><Teleport to="head"><title>Page ${i}</title></Teleport><Layout>item-${i}-${'y'.repeat(4096)}</Layout></template>`
      : "import Layout from '../Layout'; export default ()=><Layout><title>Page " +
        i +
        '</title>item-' +
        i +
        '-' +
        'y'.repeat(4096) +
        '</Layout>'
  }
  return files
}

export function mdxFiles(pages) {
  const files = {}
  for (let i = 0; i < pages; i++) {
    files['src/static-pages/item-' + i + '.mdx'] =
      '# Note ' + i + '\n\n**item-' + i + '-' + 'y'.repeat(4096) + '**'
  }
  return files
}

export function sharedFiles(count) {
  const files = {
    'src/label.js': "export const label='original'",
    'src/shared.js':
      "export async function value(i){return 'before-'+(i%10===0?(await import('./label.js')).label:'stable')}",
  }
  for (let i = 0; i < count; i++) {
    const body = 'item-' + i + '-' + 'y'.repeat(4096)
    files['src/static-pages/item-' + i + ext] = isVue
      ? '<script setup>import {value} from "../shared.js";const label=await value(' +
        i +
        ')</script><template><Teleport to="head"><title>Page ' +
        i +
        '</title></Teleport><article><b>{{label}}</b>' +
        body +
        '</article></template>'
      : "import {value} from '../shared.js';export default async function Page(){return <article><title>Page " +
        i +
        '</title><b>{await value(' +
        i +
        ')}</b>' +
        body +
        '</article>}'
  }
  return files
}
