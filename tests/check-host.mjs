import assert from 'node:assert/strict'
import { join } from 'node:path'
import { checkRoutes } from '../scripts/check/index.mjs'

// Reuse the same real Apache/Nginx applications as the deployment matrix.
export async function checkHost(site, origin) {
  const manifest = JSON.parse(await site.read('sidepages.json'))
  const routes = Object.keys(manifest.pages).map((url) => ({ url, expect: 'static' }))
  if (manifest.spa) routes.push({ url: manifest.spa.scope + 'login?next=%2Fsettings', expect: 'spa' })
  if (manifest.pages['/help/']) routes.push({ url: '/help?from=app', expect: 'static', text: 'Help' })
  if (manifest.staticScopes.includes('/help/'))
    routes.push({ url: '/help/no-such-page/', expect: '404' }, { url: '/help/v1.2', expect: '404' })
  routes.push({ url: '/assets/missing.js', expect: '404' })
  const report = await checkRoutes({ dist: join(site.root, 'dist'), origin, config: { routes } })
  assert.ok(report.ok, JSON.stringify(report.results.filter((r) => r.issues.length)))
}
