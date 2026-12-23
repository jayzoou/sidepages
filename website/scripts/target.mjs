import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { serve } from './server.mjs'
import { buildFiles, verifyGet } from './verify.mjs'

const production = 'https://jayzoou.github.io/sidepages/'

export async function target() {
  if (!process.argv.includes('--live')) return serve()
  return { url: production, close() {} }
}

export async function publishedManifest(manifest, origin = production, sha = process.env.GITHUB_SHA, log) {
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const read = buildFiles(manifest)
  async function get(path) {
    const url = new URL(path, origin)
    if (sha) url.searchParams.set('verify', sha)
    const body = await verifyGet({
      url,
      expected: read(url),
      live: true,
      log,
      revision: sha,
      waitForRevision: !!sha && !path,
      context: { client: 'fetch', type: path || 'homepage' },
      async request() {
        const res = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(15000) })
        return {
          url: res.url,
          method: 'GET',
          status: res.status,
          headers: Object.fromEntries(res.headers),
          body: await res
            .arrayBuffer()
            .then((b) => Buffer.from(b))
            .catch(() => null),
        }
      },
    })
    return body.toString()
  }
  const home = await get('')
  if (sha)
    assert.ok(home.includes('<meta name="site-revision" content="' + sha + '">'), 'Expected revision ' + sha)
  assert.ok(
    home.includes('https://github.com/jayzoou/sidepages/releases/tag/v' + version),
    'Expected release ' + version,
  )
  assert.ok(
    home.includes('https://www.npmjs.com/package/sidepages/v/' + version),
    'Expected npm package ' + version,
  )
  await get('sidepages.json')
  assert.equal(manifest.base, new URL(production).pathname)
  assert.equal(manifest.spa.fallback, 'demo/app/index.html')
  assert.equal(Object.keys(manifest.pages).length, 46)
  const sitemap = await get('sitemap.xml')
  for (const path of Object.keys(manifest.pages)) {
    assert.ok(sitemap.includes('<loc>' + production + path.slice(1) + '</loc>'), path)
  }
  console.log('Verified public homepage, route manifest and sitemap', sha || '')
}
