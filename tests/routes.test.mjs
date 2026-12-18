import { test } from 'node:test'
import assert from 'node:assert/strict'
import { match, plan } from '../dist/core/routes.js'
const root = { '/': 'index.html' },
  help = { '/help/': 'help/index.html' }
const options = { staticScopes: ['/help/'] }
const A = plan(options, '/', help, '404.html')
const B = plan(options, '/', { ...root, ...help }, null)
const C = plan({ spa: { scope: '/app/' } }, '/', root, null)
const D = plan({ mode: 'static' }, '/', root, null)
const sub = plan(options, '/site/', help, null)
for (const [id, site, url, kind, file] of [
  ['R01', A, '/', 'spa', 'index.html'],
  ['R02', A, '/dashboard?tab=2', 'spa', 'index.html'],
  ['R03', A, '/help/', 'static', 'help/index.html'],
  ['R04', A, '/help?x=1', 'redirect', '/help/?x=1'],
  ['R05', A, '/help/missing/', 'missing'],
  ['R06', A, '/assets/missing.js', 'missing'],
  ['R07', B, '/', 'static', 'index.html'],
  ['R08', B, '/login', 'spa', '__spa.html'],
  ['R09', C, '/app/settings', 'spa', 'app/index.html'],
  ['R10', C, '/apple/', 'missing'],
  ['R11', D, '/unknown/', 'missing'],
  ['R12', sub, '/site/help/', 'static', 'help/index.html'],
])
  test(id + ' ' + url, () => {
    for (const method of ['GET', 'HEAD']) {
      const result = match(site, url, method)
      assert.equal(result.kind, kind)
      assert.equal(result.location ?? result.file, file)
    }
  })
test('boundaries and invalid options', () => {
  for (const url of ['/../', '/%2e%2e/', '/x%2fy', '/%', '//foo/', '/%252e%252e'])
    assert.equal(match(A, url).kind, 'invalid')
  assert.equal(match(A, '/api/me').kind, 'pass')
  assert.equal(match(A, '/help/', 'POST').kind, 'pass')
  assert.equal(match(sub, '/help/').kind, 'pass')
  assert.equal(match(A, '/help/index.html').location, '/help/')
  assert.equal(match(C, '/app').location, '/app/')
  assert.deepEqual(plan({ hydrate: true }, '/', root, null), plan({}, '/', root, null))
  for (const hydrate of ['/', null, [1], ['/missing/'], ['/help'], ['/site/help/'], ['/help/*']])
    assert.throws(() => plan({ hydrate }, '/site/', help, null), /hydrate/)
  assert.throws(() => plan({ hydrate: ['/site/help'] }, '/site/', help, null), /Did you mean "\/help\/"\?/)
  assert.throws(() => plan({ spa: { scope: '/help' } }, '/', help, null), /conflict/)
})
