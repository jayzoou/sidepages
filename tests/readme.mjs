import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import ts from 'typescript'

function fields(text, name) {
  const source = ts.createSourceFile('api.ts', text, ts.ScriptTarget.Latest)
  const declaration = source.statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === name)
  assert.ok(declaration, 'Missing interface ' + name)
  return declaration.members.map((member) => member.name.getText(source)).sort()
}

// Run only the documented source blocks in a fresh directory under the consumer.
export async function quickstart(app, framework) {
  const base = join(app, 'node_modules/sidepages')
  const options = fields(await readFile(join(base, 'dist/core/routes.d.ts'), 'utf8'), 'Options')
  const head = fields(await readFile(join(base, 'dist/core/data.d.ts'), 'utf8'), 'PageHead')
  for (const locale of ['en', 'zh-CN']) {
    const zh = locale === 'zh-CN'
    const readme = await readFile(join(base, zh ? 'docs/zh-CN/quick-start.md' : 'README.md'), 'utf8')
    const guide = await readFile(join(base, 'docs', locale, 'guide.md'), 'utf8')
    const api = await readFile(join(base, 'docs', locale, 'api.md'), 'utf8')
    for (const key of options) assert.ok(api.includes('`' + key), locale + ' missing option ' + key)
    const headBlock = api.match(/interface PageHead \{[^}]+\}/)?.[0]
    assert.ok(headBlock, locale)
    assert.deepEqual(fields(headBlock, 'PageHead'), head, locale + ' PageHead')
    assert.match(readme, /^npm install -D sidepages$/m, locale)
    assert.doesNotMatch(readme, /\.tgz\b/, locale)
    assert.match(guide, /^npm install -D sidepages$/m, locale)
    const site = 'https://jayzoou.github.io/sidepages/' + (zh ? 'zh/' : '')
    assert.ok(
      readme.includes(
        zh
          ? '[English](https://github.com/jayzoou/sidepages/blob/main/README.md)'
          : '[简体中文](https://github.com/jayzoou/sidepages/blob/main/docs/zh-CN/quick-start.md)',
      ),
    )
    assert.ok(
      readme.includes(zh ? '为已有的 Vite SPA 添加静态页面' : 'Add static pages to your existing Vite SPA'),
    )
    for (const path of [
      '',
      'docs/',
      'examples/',
      'playground/',
      'benchmarks/',
      'docs/getting-started/',
      'docs/api/',
      'docs/migration/',
      'docs/deployment/',
      'docs/blog/',
    ]) {
      assert.ok(readme.includes('](' + site + path + ')'), locale + ' ' + path)
    }
    assert.doesNotMatch(readme, /tree\/(HEAD|v1\.0\.1)\//)
    assert.match(readme, /MDX.*SidePages 1\.1/)
    assert.ok(readme.includes('pages({ mdx: true })') && readme.includes('src/static-pages/faq.mdx'))
    assert.doesNotMatch(guide, /sidepages-1\.0\.1\.tgz/)
    assert.match(readme, /^npx vite$/m)
    assert.ok(readme.includes('dist/help/index.html') && readme.includes('dist/sidepages.json'))
    const sections = [framework]
    if (framework === 'react') sections.push('blog')
    for (const name of sections) {
      const blog = name === 'blog'
      const heading = locale + ' ' + name
      const parts = (blog ? guide : readme).split('<!-- sidepages:' + name + ' -->')
      assert.equal(parts.length, 2, heading)
      const [section, rest] = parts[1].split('<!-- /sidepages -->')
      assert.ok(rest, heading)
      const expected = [
        'vite.config.ts',
        ...(blog
          ? [
              'src/posts.ts',
              'src/static-pages/index.data.ts',
              'src/static-pages/index.tsx',
              'src/static-pages/blog/[slug].data.ts',
              'src/static-pages/blog/[slug].tsx',
            ]
          : ['src/static-pages/help.' + (framework === 'vue' ? 'vue' : 'tsx')]),
      ]
      const files = [
        ...section.matchAll(/\x60{3}(?:tsx?|vue)\n(?:\/\/ |<!-- )([^\s]+)(?: -->)?\n([\s\S]*?)\n\x60{3}/g),
      ]
      assert.deepEqual(files.map(([, file]) => file).sort(), expected.sort(), heading)
      const root = join(app, 'quick-' + locale + '-' + name)
      for (const [, file, source] of files) {
        assert.ok(file === 'vite.config.ts' || (file.startsWith('src/') && !file.includes('..')))
        const path = join(root, file)
        await mkdir(dirname(path), { recursive: true })
        await writeFile(path, source)
      }
      if (!blog)
        await writeFile(
          join(root, 'index.html'),
          '<main>Original SPA</main><script type="module">window.ready=true</script>',
        )
      await writeFile(
        join(root, 'verify.mjs'),
        `
      import {build,preview} from 'vite'
      import assert from 'node:assert/strict'
      import {readFile,readdir} from 'node:fs/promises'
      await build({logLevel:'silent'})
      const server=await preview({preview:{host:'127.0.0.1',port:0}})
      try{
        const origin=server.resolvedUrls.local[0]
        async function check(path,status,needle){
          const r=await fetch(new URL(path,origin))
          assert.equal(r.status,status,path)
          const doc=await r.text()
          assert.ok(doc.includes(needle),path)
          if(status===200 && needle!=='Original SPA') assert.doesNotMatch(doc,/<script|modulepreload/)
          return doc
        }
        if(${blog}){
          const home=await check('/',200,'${zh ? '第一篇' : 'First post'}')
          for(const [slug,heading] of [['first','${zh ? '第一篇' : 'First post'}'],['second','${zh ? '第二篇' : 'Second post'}']]){
            const path='./blog/'+slug+'/'
            assert.ok(home.includes('href="'+path+'"'))
            const article=await check(path,200,'<h1>'+heading+'</h1>')
            assert.ok(article.includes('href="../../"'))
          }
          await check('blog/missing/',404,'')
          assert.ok(!(await readdir('dist',{recursive:true})).some(f=>/\\.[mc]?js$/.test(f)))
        }else{
          const map=JSON.parse(await readFile('dist/sidepages.json','utf8'))
          assert.equal(map.pages['/help/'],'help/index.html')
          await check('dashboard',200,'Original SPA')
          await check('help/',200,'${zh ? '帮助中心' : 'Help Center'}')
          await check('help/missing/',200,'Original SPA')
        }
      }finally{await server.close()}
    `,
      )
      execFileSync(process.execPath, ['verify.mjs'], { cwd: root, stdio: 'inherit' })
      console.log('README passed', heading)
    }
  }
}
