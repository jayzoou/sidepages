import { readFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
const records = {},
  blobs = {}
for (const path of process.argv.slice(2, 4)) {
  const data = JSON.parse(await readFile(path, 'utf8'))
  Object.assign(records, data.records)
  Object.assign(blobs, data.blobs)
}
const source = `import {staticHandler} from 'sidepages/deploy'
const records=${JSON.stringify(records)}
const blobs=${JSON.stringify(blobs)}
const types={html:'text/html; charset=utf-8',js:'text/javascript',css:'text/css',svg:'image/svg+xml',json:'application/json'}
const handlers=new Map()
for (const [key,{map,site}] of Object.entries(records)){
 handlers.set(key,staticHandler(site,file=>{
  if(!Object.hasOwn(map,file))return null
  const bytes=Uint8Array.from(atob(blobs[map[file]]),c=>c.charCodeAt(0))
  return new Response(bytes,{headers:{'content-type':types[file.split('.').pop()]||'text/plain','content-length':String(bytes.length)}})
 }))
}
export default {async fetch(request){
 const key=request.headers.get('X-SidePages-Case')||(new URL(request.url).pathname.startsWith('/site/')?'react-sub':'react-A')
 const handler=handlers.get(key)
 const res=(handler && await handler(request))||new Response(null,{status:404})
 res.headers.set('cache-control','private, no-store')
 res.headers.set('vary','X-SidePages-Case, Accept')
 res.headers.set('X-SidePages-Case',key)
 return res
}}`
const result = await build({
  configFile: false,
  logLevel: 'silent',
  plugins: [
    {
      name: 'synthetic-worker',
      resolveId(id) {
        if (id.endsWith('virtual:worker')) return '\0worker'
      },
      load(id) {
        if (id === '\0worker') return source
      },
    },
  ],
  build: { lib: { entry: 'virtual:worker', formats: ['es'] }, write: false, minify: false },
})
const [chunk] = (result[0] ?? result).output
if (chunk.imports.length || chunk.code.includes('/Users/')) throw Error('Unexpected external input')
await writeFile(process.argv[4], chunk.code)
