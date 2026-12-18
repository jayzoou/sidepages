import { createApp, h } from 'vue'
import { createRouter, createWebHistory, RouterView } from 'vue-router'
import Dashboard from './Dashboard.vue'
import './site.css'

// Only the browser runs this entry. The static pages have their own document.
const storage = window.localStorage
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/dashboard' },
    {
      path: '/dashboard',
      component: Dashboard,
      props: () => ({ initial: Number(storage.getItem('sidepages:count')) }),
    },
    { path: '/settings', component: () => import('./Settings.vue') },
  ],
})
createApp({ render: () => h(RouterView) })
  .use(router)
  .mount('#app')
