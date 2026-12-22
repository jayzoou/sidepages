import { ext, isVue } from './fixture.mjs'

export function router(hash) {
  const history = hash ? 'createWebHashHistory' : 'createWebHistory'
  const router = hash ? 'HashRouter' : 'BrowserRouter'
  return isVue
    ? `import {createApp,h} from 'vue'
       import {createRouter,${history},RouterView,RouterLink} from 'vue-router'
       const router=createRouter({history:${history}(),routes:[
         {path:'/settings',component:{render:()=>h('h1','Settings')}},
         {path:'/:rest(.*)*',component:{render:()=>h('main',[
           h('h1','Dashboard'),h(RouterLink,{to:'/settings'},()=> 'Account'),
           h('a',{href:'/help/?src=app#faq'},'Help'),h('button','Login')])}}
       ]})
       createApp({render:()=>h(RouterView)}).use(router).mount('#app')`
    : `import {${router},Routes,Route,Link} from 'react-router-dom'
       import {createRoot} from 'react-dom/client'
       createRoot(document.getElementById('app')).render(<${router}><Routes>
         <Route path="/settings" element={<h1>Settings</h1>} />
         <Route path="*" element={<main><h1>Dashboard</h1><Link to="/settings">Account</Link>
           <a href="/help/?src=app#faq">Help</a><button>Login</button></main>} />
       </Routes></${router}>)`
}

// Simulate an existing service worker that returns the app shell for every navigation.
export const worker = `self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()))
self.addEventListener('fetch',e=>{if(e.request.mode==='navigate')e.respondWith(fetch('/index.html'))})`
export const publicPage = isVue
  ? '<template><h1>Public</h1></template>'
  : 'export default ()=><h1>Public</h1>'
export const settings = { ['src/static-pages/settings' + ext]: publicPage }
