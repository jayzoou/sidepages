import assert from 'node:assert/strict'
import { matrix } from './matrix.mjs'
import { ext, isVue } from './fixture.mjs'

export function deploymentCases() {
  return matrix.map(([name, input, options, base, rows]) => {
    const files = { ...input }
    const checks = [...rows]
    if (name === 'A' || name === 'sub') {
      files['src/static-pages/notes/[slug]' + ext] = isVue
        ? '<template><h1>中文文章</h1></template>'
        : 'export default ()=><h1>中文文章</h1>'
      files['src/static-pages/notes/[slug].data.ts'] =
        "export const getStaticPaths=()=>[{params:{slug:'指南'},props:{}}]"
      files['public/health'] = 'ok'
      const path = base + 'notes/' + encodeURIComponent('指南')
      checks.push(
        ['unicode', path + '/', 200, '中文文章'],
        ['unicode redirect', path + '?ref=x', 308, path + '/?ref=x'],
        ['extensionless', base + 'health', 200, 'ok'],
        ['asset', base + 'assets/missing.css', 404, ''],
        ['asset-no-extension', base + 'assets/unknown', 404, ''],
        ['node-modules', base + 'node_modules', 404, ''],
        ['non-html', base + 'dashboard', 404, '', 'application/json'],
        ['username', base + 'users/jane.doe', 200, '<title>SPA'],
        ['release', base + 'releases/v1.2', 200, '<title>SPA'],
        ['reject-html', base + 'dashboard', 404, '', 'text/html;q=0,application/json, */*'],
        ['reject-text', base + 'dashboard', 404, '', 'text/*;q=0.000, */*'],
        ['allow-html', base + 'dashboard', 200, '<title>SPA', '*/*;q=0,text/html;q=0.5'],
        ['missing-media', base + 'missing.png', 404, ''],
      )
    }
    return { name, files, options, base, checks }
  })
}
export async function replay(spec, origin, headers = {}, record = () => {}, send = fetch) {
  const { checks, base, name } = spec
  for (const [id, path, status, expected, accept = 'text/html'] of checks) {
    let get
    for (const method of ['GET', 'HEAD']) {
      const label = [name, id, method, path].join(' ')
      const request = async (url, accept, verb) =>
        send(origin + url, {
          method: verb,
          headers: { ...headers, accept },
          redirect: 'manual',
          signal: AbortSignal.timeout(15000),
        })
      const res = await request(path, accept, method)
      const text = await res.text()
      const location = res.headers.get('location')
      const type = res.headers.get('content-type')?.split(';')[0]
      record({
        name,
        id,
        path,
        accept,
        method,
        status: res.status,
        type,
        location,
        bytes: Buffer.byteLength(text),
      })
      assert.equal(res.status, status, label + ' ' + text.slice(0, 120))
      if (status === 308) {
        assert.ok(location, label)
        const target = new URL(location, origin)
        assert.equal(target.origin, origin, label)
        // Apache uses lower-case hexadecimal digits in percent-encoded redirects.
        assert.equal(
          target.pathname.replace(/%[0-9a-f]{2}/gi, (byte) => byte.toUpperCase()) +
            target.search +
            target.hash,
          expected,
          label,
        )
      }
      if (method === 'HEAD') {
        assert.equal(text, '', label)
        assert.equal(type, get.type, label)
        assert.equal(location, get.location, label)
        continue
      }
      get = { type, location }
      if (status === 308) continue
      assert.ok(text.includes(expected), label + ' ' + text.slice(0, 150))
      const spa = expected === '<title>SPA'
      if (spa) assert.match(text, /<script[^>]*src=/, label)
      else assert.doesNotMatch(text, /<title>SPA|<script|modulepreload/, label)
      if (status !== 200) continue
      if (id === 'R03' || id === 'R12') assert.match(text, /<h1>Help/, label)
      const urls = [...text.matchAll(/(?:href|src)="([^"]+)"/g)]
        .map((m) => m[1])
        .filter((href) => /\.(js|css|svg)$/.test(href))
      if (spa)
        assert.ok(
          urls.some((u) => u.endsWith('.js')),
          label,
        )
      if (id === 'R03' || id === 'R12')
        for (const suffix of ['.css', '.svg'])
          assert.ok(
            urls.some((u) => u.endsWith(suffix)),
            label,
          )
      for (const url of urls) {
        assert.ok(url.startsWith(base) && !url.startsWith('//') && !url.includes('/site/site/'), url)
        const asset = await request(url, '*/*', 'GET')
        assert.equal(asset.status, 200, label + ' ' + url)
        assert.match(
          asset.headers.get('content-type') ?? '',
          url.endsWith('.js') ? /javascript/ : url.endsWith('.css') ? /text\/css/ : /image\/svg/,
          label,
        )
        assert.ok((await asset.arrayBuffer()).byteLength)
      }
    }
  }
}
