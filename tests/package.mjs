import { execFileSync } from 'node:child_process'
import { packPlugin, runNpm } from '../scripts/pack.mjs'
import { quickstart } from './readme.mjs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { readdir, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { pathToFileURL } from 'node:url'
import { tmpdir } from 'node:os'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

// Windows TEMP can use an 8.3 alias. Vite resolves the long path, so keep
// the consumer's cwd and Node's module cache on that same path.
const root = await mkdtemp(join(await realpath(tmpdir()), 'sidepages-consumer-'))
const run = (args, cwd) => runNpm(args, { cwd, encoding: 'utf8' })
try {
  run(['run', 'build:check'], process.cwd())
  const docs = ['CHANGELOG.md', 'docs/en/migration.md', 'docs/zh-CN/migration.md']
  const originals = await Promise.all(docs.map((file) => readFile(file, 'utf8')))
  const pack = await packPlugin(root)
  assert.deepEqual(await Promise.all(docs.map((file) => readFile(file, 'utf8'))), originals)
  const pkg = JSON.parse(await readFile('package.json', 'utf8'))
  const lock = JSON.parse(await readFile('package-lock.json', 'utf8'))
  assert.equal(pack.name, 'sidepages')
  assert.equal(pack.version, pkg.version)
  assert.equal(pack.version, lock.version)
  assert.equal(pack.version, lock.packages[''].version)
  assert.deepEqual(Object.keys(pkg.exports).sort(), ['./deploy', './react', './vue'])
  assert.deepEqual(Object.keys(pkg.dependencies), ['parse5'])
  assert.equal(pkg.optionalDependencies, undefined)
  assert.equal(pkg.author, 'jayzoou')
  const repo = 'https://github.com/jayzoou/sidepages'
  assert.equal(pkg.repository.url, 'git+' + repo + '.git')
  assert.equal(pkg.homepage, 'https://jayzoou.github.io/sidepages/')
  assert.equal(pkg.bugs.url, repo + '/issues')
  const allowed = [
    'package.json',
    'README.md',
    'docs/zh-CN/quick-start.md',
    ...['en', 'zh-CN'].flatMap((locale) =>
      ['guide', 'api', 'migration', 'deployment'].map((file) => 'docs/' + locale + '/' + file + '.md'),
    ),
    'examples/nginx/hybrid.conf',
    'CHANGELOG.md',
    'LICENSE',
    'docs/api-1.0.zh-CN.md',
    'docs/migration-1.0.zh-CN.md',
  ]
  for (const file of await readdir('src', { recursive: true })) {
    if (!file.endsWith('.ts')) continue
    const stem = file.slice(0, -3).replaceAll('\\', '/')
    allowed.push('dist/' + stem + '.js')
    if (!stem.includes('/') || ['core/data', 'core/routes', 'core/entries'].includes(stem))
      allowed.push('dist/' + stem + '.d.ts')
  }
  assert.deepEqual(pack.files.map((f) => f.path).sort(), allowed.sort())
  // npm can select any matching root README, even one omitted from the files list.
  const isRootReadme = (path) => /^readme(?:\.[^/]*)?$/i.test(path)
  assert.deepEqual((await readdir('.')).filter(isRootReadme), ['README.md'])
  assert.deepEqual(pack.files.map((f) => f.path).filter(isRootReadme), ['README.md'])
  const tarball = await readFile(join(root, pack.filename))
  const digest = createHash('sha256').update(tarball).digest('hex')
  console.log(pack.filename, pack.files.length, 'files, sha256', digest)
  // Distinguish compressor differences from changed files or tar headers.
  console.log(
    'tar sha256',
    createHash('sha256').update(gunzipSync(tarball)).digest('hex'),
    'zlib',
    process.versions.zlib,
  )
  assert.ok(pack.size <= 50 * 1024)
  for (const file of ['LICENSE', 'README.md']) assert.ok(pack.files.some((f) => f.path === file))
  assert.ok(!pack.files.some((f) => f.path.includes('.sidepages-')))
  assert.ok(!pack.files.some((f) => f.path.endsWith('.node')))
  console.log({ tarballBytes: pack.size, unpackedBytes: pack.unpackedSize })
  assert.ok(
    !pack.files.some(
      (f) =>
        f.path.startsWith('tests/') ||
        (f.path.startsWith('examples/') && f.path !== 'examples/nginx/hybrid.conf'),
    ),
  )
  const [cli] = JSON.parse(
    run(
      ['pack', '--pack-destination', root, '--ignore-scripts', '--json'],
      join(process.cwd(), 'local-pack/cli'),
    ),
  )
  assert.equal(cli.name, 'sidepages-check')
  assert.equal(cli.version, pkg.version)
  assert.deepEqual(cli.files.map((item) => item.path).sort(), [
    'LICENSE',
    'README.md',
    'package.json',
    'sidepages-check.mjs',
  ])
  const cliPath = join(root, cli.filename)
  const isolated = join(root, 'cli')
  await mkdir(isolated)
  await writeFile(
    join(isolated, 'package.json'),
    JSON.stringify({ private: true, scripts: { verify: 'sidepages-check' } }),
  )
  run(['install', '--offline', '--ignore-scripts', '--no-fund', '--no-audit', cliPath], isolated)
  const lockfile = JSON.parse(await readFile(join(isolated, 'package-lock.json'), 'utf8'))
  assert.deepEqual(Object.keys(lockfile.packages), ['', 'node_modules/sidepages-check'])
  const verify = (...args) => run(['run', '--silent', 'verify', '--', ...args], isolated)
  assert.equal(verify('--version').trim(), pkg.version)
  assert.match(verify('--help'), /--strict/)
  const single = await readFile('local-pack/sidepages-check.mjs')
  console.log('Standalone CLI sha256', createHash('sha256').update(single).digest('hex'))
  assert(single.equals(await readFile(join(isolated, 'node_modules/sidepages-check/sidepages-check.mjs'))))
  console.log(
    cli.filename,
    cli.size,
    'bytes, sha256',
    createHash('sha256')
      .update(await readFile(cliPath))
      .digest('hex'),
  )
  const { devDependencies } = pkg

  for (const framework of ['react', 'vue']) {
    const app = join(root, framework)
    await mkdir(app)
    const put = (name, source) => writeFile(join(app, name), source)
    const vue = framework === 'vue'
    assert.ok(pack.files.some((f) => f.path === 'dist/' + framework + '.d.ts'))
    const selected = [
      'vite',
      'typescript',
      '@types/node',
      '@vitejs/plugin-' + framework,
      framework,
      ...(vue ? [] : ['react-dom', '@types/react', '@types/react-dom']),
    ]
    const tools = Object.fromEntries(selected.map((name) => [name, devDependencies[name]]))
    const install = (...args) =>
      run(['install', '--ignore-scripts', '--prefer-offline', '--no-audit', '--no-fund', ...args], app)
    async function checkDependencies(pure) {
      const { packages } = JSON.parse(await readFile(join(app, 'package-lock.json'), 'utf8'))
      const blocked = [
        'sharp',
        ...(vue
          ? ['react', 'react-dom', '@types/react', '@vitejs/plugin-react', 'react-router', 'react-router-dom']
          : ['vue', '@vue/server-renderer', '@vitejs/plugin-vue', 'vue-router']),
      ]
      if (pure)
        blocked.push(
          '@mdx-js/rollup',
          '@mdx-js/mdx',
          'react-router',
          'react-router-dom',
          'vue-router',
          'playwright-core',
        )
      for (const name of blocked)
        assert.ok(!Object.keys(packages).some((path) => path.endsWith('node_modules/' + name)), name)
    }
    console.log(framework + ' isolated consumer')
    await put(
      'package.json',
      JSON.stringify({
        type: 'module',
        private: true,
        devDependencies: { ...tools, sidepages: 'file:../' + pack.filename },
      }),
    )
    install()
    await checkDependencies(true)
    const other = vue ? 'react' : 'vue'
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `
      import assert from 'node:assert/strict'
      await assert.rejects(import('sidepages/${other}'), /sidepages\\/${other} requires ${other}@/)
    `,
      ],
      { cwd: app },
    )
    const base = join(app, 'node_modules/sidepages')
    for (const file of allowed) {
      const installed = await readFile(join(base, file))
      if (!docs.includes(file)) {
        assert.ok(installed.equals(await readFile(file)), 'Unexpected package change in ' + file)
        continue
      }
      const doc = installed.toString()
      const original = originals[docs.indexOf(file)]
      assert.ok(doc.length < original.length)
      assert.ok(doc.includes(repo + '/blob/v' + pkg.version + '/' + file))
      if (file === 'CHANGELOG.md') {
        const releases = (text) => text.match(/^## .+$/gm)
        assert.deepEqual(releases(doc), releases(original).slice(0, 3))
      } else {
        assert.match(doc, /npm ls vite/)
        assert.ok(doc.includes('1.0.1'))
        assert.ok(!doc.includes('## From 0.5') && !doc.includes('## 从 0.5 升级'))
      }
    }
    for (const file of allowed.filter((f) => f.endsWith('.md'))) {
      const doc = await readFile(join(base, file), 'utf8')
      for (const [, link, anchor] of doc.matchAll(/\]\(([^)#\s]*)(?:#([^\s)]+))?\)/g)) {
        if (link.startsWith('https://')) continue
        const target = link ? posix.join(posix.dirname(file), link) : file
        assert.ok(allowed.includes(target), file + ' → ' + link)
        if (anchor) {
          const source = await readFile(join(base, target), 'utf8')
          assert.ok(source.includes('id="' + anchor + '"'), file + ' → ' + target + '#' + anchor)
        }
      }
    }
    await quickstart(app, framework)
    await put(
      'api.ts',
      (await readFile('tests/api.ts', 'utf8')).replace('sidepages/react', 'sidepages/' + framework),
    )
    await put(
      'vite.config.ts',
      [
        "import plugin from '@vitejs/plugin-" + framework + "'",
        "import { apacheRules,staticHandler,type Manifest } from 'sidepages/deploy'",
        "import pages, { type Options } from 'sidepages/" + framework + "'",
        'export default ({mode}:{mode:string})=>{',
        "const options: Options = {mode:'static',dir:'pages',hydrate:mode==='interactive'?['/sample/']:false}",
        'return { plugins: [plugin(), pages(options)] }}',
      ].join('\n'),
    )
    await put(
      'tsconfig.json',
      JSON.stringify({
        include: ['*.ts', 'pages'],
        compilerOptions: {
          strict: true,
          noEmit: true,
          ...(!vue && { jsx: 'react-jsx' }),
          module: 'NodeNext',
          target: 'ES2023',
        },
      }),
    )
    await mkdir(join(app, 'pages'))
    if (vue) {
      await put(
        'pages/index.vue',
        `<script setup lang="ts">defineProps<{label:string}>()</script><template><h1>{{label}}</h1></template>`,
      )
      await put(
        'pages/[slug].vue',
        `<script setup lang="ts">defineProps<{text:string}>()</script><template><article>{{text}}</article></template>`,
      )
    } else {
      await put('pages/[slug].tsx', 'export default ({text}:{text:string})=><article>{text}</article>')
      await put('pages/index.tsx', 'export default ({label}:{label:string}) => <h1>{label}</h1>')
    }
    await put(
      'pages/index.data.ts',
      "import type { PageData } from 'sidepages/" +
        framework +
        "'; export const load=():PageData<{label:string}>=>({props:{label:'Installed'}})",
    )
    await put(
      'pages/[slug].data.ts',
      "import type { StaticPath } from 'sidepages/" +
        framework +
        "'; export function getStaticPaths():StaticPath<{text:string}>[]{return [{params:{slug:'sample'},props:{text:'Packed'},head:{title:'Detail'}}]}",
    )
    await put(
      'probe.mjs',
      [
        "import { build, preview } from 'vite'",
        'const start=performance.now()',
        "await build({logLevel:'silent'})",
        'const elapsed=performance.now()-start',
        "const server=await preview({preview:{host:'127.0.0.1',port:0}})",
        'try {',
        ' const response=await fetch(server.resolvedUrls.local[0])',
        ' const html=await response.text()',
        " if(!response.ok || !html.includes('<h1>Installed</h1>') || html.includes('<script')) throw Error(html)",
        " const post=await fetch(new URL('sample/',server.resolvedUrls.local[0]))",
        ' const article=await post.text()',
        " if(!post.ok || !article.includes('<title>Detail</title>') || !article.includes('<article>Packed</article>') || article.includes('<script')) throw Error(article)",
        ' console.log(JSON.stringify({elapsedMs:Math.round(elapsed),htmlBytes:Buffer.byteLength(html+article)}))',
        '}finally{await server.close()}',
        "await build({mode:'interactive',logLevel:'silent'})",
      ].join('\n'),
    )
    const metrics = JSON.parse(execFileSync(process.execPath, ['probe.mjs'], { cwd: app, encoding: 'utf8' }))
    assert.match(await readFile(join(app, 'dist/sample/index.html'), 'utf8'), /sidepages-root/)
    assert.doesNotMatch(await readFile(join(app, 'dist/index.html'), 'utf8'), /<script/)
    await writeFile(
      join(isolated, 'routes.json'),
      JSON.stringify({ routes: [{ url: '/sample/', expect: 'static' }] }),
    )
    const args = ['--routes', join(isolated, 'routes.json'), '--dist', join(app, 'dist'), '--json']
    assert.equal(JSON.parse(verify(...args)).ok, true)
    run(['exec', '--offline', '--', 'tsc', '--noEmit'], app)
    const browser = await chromium.launch()
    try {
      const page = await browser.newPage({ javaScriptEnabled: false })
      await page.goto(pathToFileURL(join(app, 'dist/index.html')).href)
      assert.equal(await page.locator('h1').innerText(), 'Installed')
    } finally {
      await browser.close()
    }

    console.log(metrics)
    // Only add the router and test runner after verifying the standalone site.
    await put(
      'missing-mdx.mjs',
      `
      import {build} from 'vite'
      import pages from 'sidepages/${framework}'
      import assert from 'node:assert/strict'
      await assert.rejects(build({configFile:false,logLevel:'silent',plugins:[pages({mode:'static',mdx:true,dir:'only-mdx'})]}), /npm install -D @mdx-js\\/rollup/)
    `,
    )
    await mkdir(join(app, 'only-mdx'))
    await put('only-mdx/index.mdx', '# Install the compiler')
    execFileSync(process.execPath, ['missing-mdx.mjs'], { cwd: app, stdio: 'inherit' })
    const router = vue ? 'vue-router' : 'react-router-dom'
    install(
      '--save-dev',
      cliPath,
      '@mdx-js/rollup@' + devDependencies['@mdx-js/rollup'],
      router + '@' + devDependencies[router],
      'playwright-core@' + devDependencies['playwright-core'],
    )
    await checkDependencies(false)
    await mkdir(join(app, 'tests'))
    await cp('examples/route-check.json', join(app, 'examples/route-check.json'))
    const tests = [
      'check-cli.mjs',
      'contract.test.mjs',
      'entries.test.mjs',
      'mdx.test.mjs',
      'cache.test.mjs',
      'compat.test.mjs',
      'hosting.test.mjs',
      'scale.test.mjs',
      'browser.mjs',
      'hydrate.test.mjs',
      'interactive.mjs',
      'budget.mjs',
      ...(vue ? ['vue.mjs'] : []),
    ]
    for (const file of [...tests, 'fixture.mjs', 'scale-cases.mjs', 'matrix.mjs'])
      await cp(join('tests', file), join(app, 'tests', file))
    for (const example of [framework + '-hybrid', ...(vue ? [] : ['static-blog'])]) {
      await cp(join('examples', example), join(app, 'examples', example), {
        recursive: true,
        filter: (path) => !/(^|[/\\])(node_modules|dist|\.DS_Store)$/.test(path),
      })
    }
    execFileSync(
      process.execPath,
      ['--test', '--test-concurrency=1', '--test-reporter=spec', ...tests.map((name) => join('tests', name))],
      { cwd: app, env: { ...process.env, SIDEPAGES_FRAMEWORK: framework }, stdio: 'inherit' },
    )
  }
  if (process.argv.includes('--keep')) {
    for (const artifact of [pack, cli]) {
      const output = join('releases', pack.version, artifact.filename)
      const bytes = await readFile(join(root, artifact.filename))
      await mkdir(dirname(output), { recursive: true })
      try {
        await writeFile(output, bytes, { flag: 'wx' })
      } catch (err) {
        if (err.code !== 'EEXIST') throw err
        assert.ok(
          (await readFile(output)).equals(bytes),
          'Different tarball already exists. Choose an empty output directory or archive the earlier candidate first.',
        )
      }
      console.log('Verified local tarball:', output)
    }
  }
} finally {
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
}
