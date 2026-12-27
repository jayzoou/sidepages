import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { parse } from 'parse5'
const read = (file) => readFileSync('dist/' + file)
const site = JSON.parse(read('sidepages.json'))
const pkg = JSON.parse(readFileSync('node_modules/sidepages/package.json'))
const lock = JSON.parse(readFileSync('package-lock.json')).packages['node_modules/sidepages']
const sitePackage = JSON.parse(readFileSync('package.json'))
assert.equal(pkg.version, sitePackage.version)
assert.equal(pkg.version, sitePackage.devDependencies.sidepages)
assert.equal(lock.version, pkg.version)
assert.equal(lock.resolved, 'https://registry.npmjs.org/sidepages/-/sidepages-' + pkg.version + '.tgz')
const release = JSON.parse(readFileSync('../docs/results/release-1.2.1.json'))
assert.equal(pkg.version, release.version)
assert.equal(lock.integrity, release.integrity)
assert.equal(site.base, '/sidepages/')
assert.equal(site.spa.fallback, 'demo/app/index.html')
assert.equal(site.notFound, '404.html')
const files = readdirSync('dist', { recursive: true }).map((file) => file.replaceAll('\\', '/'))
const sitemap = read('sitemap.xml').toString()
const root = new URL(site.base, process.env.SITE_ORIGIN || 'https://jayzoou.github.io')
assert.deepEqual(
  Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (m) => m[1]),
  Object.keys(site.pages)
    .sort()
    .map((path) => new URL(path.slice(1), root).href),
)
const spa = site.spa.scope
const pages = { ...site.pages, [spa]: site.spa.fallback, '/404.html': site.notFound }
assert.deepEqual(files.filter((f) => f.endsWith('.html')).sort(), Object.values(pages).sort())
const interactive = ['/demo/calculator/', '/zh/demo/calculator/']
const anchors = {},
  links = []
const origin = 'https://example.invalid'
let staticCount = 0
for (const [path, file] of Object.entries(pages)) {
  const html = read(file).toString()
  const ids = new Set()
  anchors[path] = ids
  const items = []
  function visit(node) {
    if (node.attrs) {
      const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value]))
      if (attrs.id) {
        assert.ok(!ids.has(attrs.id), path + ' duplicate ' + attrs.id)
        ids.add(attrs.id)
      }
      if (attrs.href || attrs.src) links.push([path, attrs.href || attrs.src])
      items.push({ tag: node.tagName, ...attrs })
    }
    for (const child of node.childNodes || []) visit(child)
  }
  visit(parse(html))
  const by = (tag) => items.filter((i) => i.tag === tag)
  assert.equal(by('title').length, 1, path)
  assert.ok(!html.includes('BUILD_ONLY_KEY') && !html.includes('/Users/'), file)
  if (path === spa) {
    assert.ok(by('script').length)
    continue
  }
  const hydrate = interactive.includes(path)
  assert.equal(by('h1').length, 1, path)
  assert.equal(by('script').length, hydrate ? 2 : 0, path)
  assert.equal(ids.has('sidepages-root'), hydrate, path)
  if (!hydrate) {
    assert.ok(!items.some((i) => i.rel === 'modulepreload' || i.as === 'script'), file)
    assert.ok(items.some((i) => ['static', 'error'].includes(i['data-mode'])))
    staticCount++
  }
  assert.ok(
    by('a').some((i) => i.href === 'https://github.com/jayzoou/sidepages/releases/tag/v' + pkg.version),
    path,
  )
  assert.ok(
    by('a').some((i) => i.href === 'https://www.npmjs.com/package/sidepages/v/' + pkg.version),
    path,
  )
  if (path.endsWith('/examples/')) {
    const prefix = 'https://github.com/jayzoou/sidepages/tree/v' + pkg.version + '/examples/'
    for (const folder of ['react-hybrid', 'vue-hybrid', 'static-blog', 'react-mdx', 'vue-mdx', 'vue-entries'])
      assert.ok(
        by('a').some((item) => item.href === prefix + folder),
        path + ' ' + folder,
      )
  }
  if (file === site.notFound) continue
  const zh = path.startsWith('/zh/')
  if (/\/docs\/(routing|deployment)\/$/.test(path)) {
    const guide =
      'https://github.com/jayzoou/sidepages/blob/v' +
      pkg.version +
      '/docs/check-routes' +
      (zh ? '.zh-CN' : '') +
      '.md'
    assert.ok(
      by('a').some((item) => item.href === guide),
      path + ' checker guide',
    )
    assert.ok(html.includes('sidepages-check.mjs'), path + ' standalone CLI')
  }
  if (path.endsWith('/docs/troubleshooting/')) {
    for (const marker of ['Windows 8.3', 'realpathSync.native', 'MDX changed repeatedly'])
      assert.ok(html.includes(marker), path + ' missing ' + marker)
    assert.ok(html.includes('503') && html.includes('UTC'), path + ' missing deployment diagnostics')
  }
  if (path.endsWith('/docs/migration/')) {
    for (const section of ['0.5', 'vite-react-static', '1.0.1']) {
      assert.ok(html.includes(section), path + ' missing migration instructions for ' + section)
    }
  }
  const other = zh ? path.slice(3) : '/zh' + path
  assert.equal(by('html')[0].lang, zh ? 'zh-CN' : 'en')
  assert.ok(by('meta').some((i) => i.name === 'description' && i.content))
  assert.equal(by('a').find((i) => 'data-lang' in i)?.href, site.base + other.slice(1), file)
  assert.ok(site.pages[other], file)
  const canonical = by('link').find((i) => i.rel === 'canonical')
  assert.equal(canonical.href, new URL(path.slice(1), root).href)
  const alternates = by('link').filter((i) => i.rel === 'alternate')
  assert.equal(alternates.length, 3)
  for (const [lang, route] of [
    ['zh-CN', zh ? path : other],
    ['en', zh ? other : path],
    ['x-default', zh ? other : path],
  ]) {
    const url = new URL(alternates.find((i) => i.hreflang === lang).href)
    assert.equal(url.pathname, site.base + route.slice(1), path)
    assert.equal(url.origin, new URL(canonical.href).origin)
  }
  if (path.endsWith('/docs/')) assert.ok(by('a').filter((i) => i.href?.includes('/docs/')).length >= 14, path)
  if (/\/docs\/.+\/$/.test(path)) {
    assert.ok(by('h2').length > 0, path)
    for (const title of by('h2'))
      assert.ok(
        links.some(([from, to]) => from === path && to === '#' + title.id),
        path,
      )
  }
  if (path === '/' || path === '/zh/') {
    const css = by('link')
      .filter((i) => i.rel === 'stylesheet')
      .map((i) => i.href.slice(site.base.length))
    const htmlBytes = gzipSync(html).length,
      cssBytes = css.reduce((total, f) => total + gzipSync(read(f)).length, 0)
    console.log(path, 'HTML gzip', htmlBytes, 'CSS gzip', cssBytes)
    assert.ok(htmlBytes <= 25 * 1024 && cssBytes <= 15 * 1024)
  }
}
for (const [path, link] of links) {
  const target = new URL(link, origin + site.base + path.slice(1))
  if (target.origin !== origin) continue
  assert.ok(target.pathname.startsWith(site.base), path + ' escapes base: ' + link)
  const key = target.pathname.slice(site.base.length - 1)
  if (!pages[key]) {
    assert.ok(files.includes(key.slice(1)) && existsSync('dist' + key), path + ' broken link ' + link)
  } else if (target.hash && key !== spa)
    assert.ok(anchors[key].has(target.hash.slice(1)), path + ' broken anchor ' + link)
}
assert.equal(staticCount, 45)
assert.equal(Object.keys(site.pages).length, 46)
console.log(
  'Verified',
  links.length,
  'references,',
  staticCount,
  'script-free documents including 404, 2 hydrated and 1 SPA',
)
