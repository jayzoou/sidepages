import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { readFileSync } from 'node:fs'
import { serve } from './server.mjs'

const production = 'https://jayzoou.github.io/sidepages/'

export async function target() {
  if (!process.argv.includes('--live')) return serve()
  return { url: production, close() {} }
}

export async function publishedManifest() {
  const sha = process.env.GITHUB_SHA
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  // The deployment API can finish before all CDN locations serve the new build.
  const attempts = sha ? 25 : 3
  for (let i = 0; i < attempts; i++) {
    try {
      const get = async (path) => {
        const url = new URL(path, production)
        if (sha) url.searchParams.set('verify', sha)
        const response = await fetch(url, { signal: AbortSignal.timeout(15000) })
        assert.equal(response.status, 200, url.href)
        return response.text()
      }
      const home = await get('')
      if (sha)
        assert.ok(
          home.includes('<meta name="site-revision" content="' + sha + '">'),
          'Expected revision ' + sha,
        )
      assert.ok(
        home.includes('https://github.com/jayzoou/sidepages/releases/tag/v' + version),
        'Expected release ' + version,
      )
      assert.ok(
        home.includes('https://www.npmjs.com/package/sidepages/v/' + version),
        'Expected npm package ' + version,
      )
      const manifest = JSON.parse(await get('sidepages.json'))
      assert.equal(manifest.base, new URL(production).pathname)
      assert.equal(manifest.spa.fallback, 'demo/app/index.html')
      assert.equal(Object.keys(manifest.pages).length, 46)
      const sitemap = await get('sitemap.xml')
      for (const path of Object.keys(manifest.pages)) {
        assert.ok(sitemap.includes('<loc>' + production + path.slice(1) + '</loc>'), path)
      }
      console.log('Verified public homepage, route manifest and sitemap', sha || '')
      return manifest
    } catch (err) {
      if (i === attempts - 1) throw err
      console.warn('Waiting for Pages:', err.message)
      await delay(10000)
    }
  }
}
