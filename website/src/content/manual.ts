import MarkdownIt from 'markdown-it'
import { createHighlighter } from 'shiki'
import { chapters, doc, href, repo, tag, version, type Chapter } from '../site'
import readmeEN from '../../../README.md?raw'
import readmeZH from '../../../docs/zh-CN/quick-start.md?raw'
import guideEN from '../../../docs/en/guide.md?raw'
import guideZH from '../../../docs/zh-CN/guide.md?raw'
import apiEN from '../../../docs/en/api.md?raw'
import apiZH from '../../../docs/zh-CN/api.md?raw'
import deployEN from '../../../docs/en/deployment.md?raw'
import deployZH from '../../../docs/zh-CN/deployment.md?raw'
import migrateEN from '../../../docs/en/migration.md?raw'
import migrateZH from '../../../docs/zh-CN/migration.md?raw'
import config from '../../vite.config.ts?raw'
import type { StaticPath } from 'sidepages/react'
import type { Article } from '../components/Docs'

function between(source: string, start: string, end: string) {
  const content = source.split(start)[1]
  if (!content?.includes(end)) throw Error('Documentation section changed: ' + start)
  return content.split(end)[0].trim()
}
const fence = (lang: string, text: string) => '\n\n```' + lang + '\n' + text.trim() + '\n```\n\n'
const body = (text: string) => text.split('\n').slice(4).join('\n').replace(/^### /gm, '## ')
export function source(zh: boolean): Record<Chapter, string> {
  const guide = zh ? guideZH : guideEN,
    readme = zh ? readmeZH : readmeEN
  const pick = (en: string, cn: string) => (zh ? cn : en)
  const h = (en: string, cn: string) => '\n\n## ' + pick(en, cn) + '\n\n'
  const install = fence('sh', 'npm install -D sidepages')
  const build =
    fence('sh', 'npx vite') +
    pick(
      'Open `/help/`, change the heading, refresh and stop the server. Then run the production preview.',
      '打开 `/help/`，修改标题并刷新，停止开发服务后再构建并预览。',
    ) +
    fence('sh', 'npx vite build\nnpx vite preview')
  const adapter = (kind: 'react' | 'vue') => {
    const blocks = between(readme, '<!-- sidepages:' + kind + ' -->', '<!-- /sidepages -->').split(
      /\n\n(?=```(?:tsx|vue)\n)/,
    )
    if (blocks.length !== 2) throw Error('Expected two adapter snippets')
    return (
      pick(
        'Keep your existing SPA entry point. Install SidePages as a development dependency.',
        '保留现有 SPA 入口。将 SidePages 安装为开发依赖。',
      ) +
      install +
      h('Register the plugin', '注册插件') +
      pick(
        'Add `pages()` after the official framework plugin. Keep your other options.',
        '将 `pages()` 放在官方框架插件后，保留原有配置。',
      ) +
      '\n\n' +
      blocks[0] +
      h('Create a page', '创建页面') +
      blocks.slice(1).join('\n\n') +
      h('Check the output', '检查产物') +
      build +
      pick(
        'Open `/help/` with scripts disabled. Inspect `dist/help/index.html` and refresh an existing SPA route.',
        '禁用脚本后打开 `/help/`，查看 `dist/help/index.html`，再刷新一个已有 SPA 路由。',
      ) +
      '\n\n[' +
      pick('Full hybrid example', '完整混合站示例') +
      '](' +
      repo +
      '/tree/' +
      tag +
      '/examples/' +
      kind +
      '-hybrid)'
    )
  }
  const makeLink = (slug: Chapter, label: string) => '[' + label + '](' + doc(zh, slug) + ')'
  const configNotes = between(
    guide,
    zh ? '## 配置' : '## Choose page URLs',
    zh ? '## 按页水合' : '## Hydrate a calculator',
  )
  const hydration = between(
    guide,
    zh ? '## 按页水合' : '## Hydrate a calculator',
    zh ? '## 构建时数据和动态页面' : '<a id="blog">',
  )
  const blog = between(
    guide,
    zh ? '### 从空目录创建纯静态博客' : '## A static blog from scratch',
    zh ? '### 数据约束' : '## Data and troubleshooting',
  )
  const rules = zh
    ? between(guide, '### 数据约束', '## 常见问题')
    : between(guide, '## Data and troubleshooting', '- If a refresh')
  return {
    'getting-started':
      pick(
        'Add one static page to a Vite application without changing your router or SPA entry point.',
        '为已有 Vite 应用添加一个静态页面，保留 Router 和 SPA 入口。',
      ) +
      ' ' +
      makeLink('choosing', pick('Check whether it fits your project.', '了解适用场景。')) +
      h('Prerequisites', '准备项目') +
      pick(
        'Use an ESM Vite app with Node.js ≥ 22.12, Vite `^8.4.4` and your framework’s official Vite plugin.',
        '准备 ESM 格式的 Vite 项目，使用 Node.js ≥ 22.12、Vite `^8.4.4` 和对应的官方框架插件。',
      ) +
      h('Install', '安装') +
      install +
      h('Choose your adapter', '选择适配器') +
      '- ' +
      makeLink('react', 'React 19 + React DOM 19') +
      ' · `sidepages/react`\n- ' +
      makeLink('vue', 'Vue ^3.5.0') +
      ' · `sidepages/vue`\n\n' +
      pick(
        'Follow one of the guides above to add the plugin and a Help component. Starting without an app? Try the ',
        '按上方任一指南添加插件和帮助页组件。没有现成应用？可以直接创建',
      ) +
      makeLink('blog', pick('static blog', '纯静态博客')) +
      pick('.', '。') +
      h('Build and preview', '构建和预览') +
      build +
      pick(
        'Visit `/help/` and an existing client route. The HTML lives at `dist/help/index.html`. Check the routing map in `dist/sidepages.json` before deploying.',
        '访问 `/help/` 和现有客户端路由。生成的页面位于 `dist/help/index.html`。部署前检查 `dist/sidepages.json` 中的路由映射。',
      ),
    choosing:
      pick(
        'Start with what the server must return on a direct visit.',
        '先确定用户直接打开网址时需要收到什么内容。',
      ) +
      h('Add a few public pages', '在应用旁增加公开页面') +
      pick(
        'Keep the SPA for the dashboard. Generate help or legal pages during the same build. Use normal links across that boundary. See ',
        '控制台继续走 SPA，帮助和条款页随同一次构建输出 HTML。用普通链接跨页面跳转。参考',
      ) +
      makeLink('routing', pick('routing and fallback', '路由与回退')) +
      h('Publish a standalone blog', '发布独立博客') +
      pick(
        'Choose static mode if every URL is known at build time. Hydrate only interactive pages. Try the ',
        '所有网址都能在构建时确定时，可使用纯静态模式，只为有交互的页面开启水合。试试',
      ) +
      makeLink('blog', pick('blog tutorial', '博客教程')) +
      h('When another tool fits better', '需要其他工具的场景') +
      pick(
        '- Existing Router loaders must produce HTML automatically? Choose a router-aware prerenderer.\n- Need fresh data or personalization per request? Choose a runtime SSR framework.\n- Want built-in themes, search and content editing? Consider a documentation platform.',
        '- 需要自动执行已有 Router 的 loader 并输出 HTML 时，选择适配该路由的预渲染方案。\n- 每次请求都依赖最新数据或用户身份时，选择运行时 SSR 框架。\n- 需要内置主题、搜索与内容编辑时，优先考虑文档平台。',
      ) +
      h('Edit a working example locally', '在本地编辑示例') +
      pick(
        'Clone the tagged examples with their lockfile. Choose `npm run dev` for React or `npm run dev:vue` for Vue. Open `/help/`, edit the heading in `examples/react-hybrid/src/static-pages/help.tsx` or `examples/vue-hybrid/src/static-pages/help/index.vue`, then reload. Stop the server, run `npm run build:examples` and inspect the corresponding `dist/help/index.html`.',
        '按标签下载带锁文件的示例。React 使用 `npm run dev`，Vue 使用 `npm run dev:vue`。打开 `/help/`，修改 `examples/react-hybrid/src/static-pages/help.tsx` 或 `examples/vue-hybrid/src/static-pages/help/index.vue` 的标题并刷新。停止服务后运行 `npm run build:examples`，查看对应示例的 `dist/help/index.html`。',
      ) +
      fence('sh', 'git clone --depth 1 --branch ' + tag + ' ' + repo + '.git\ncd sidepages\nnpm ci'),
    react: adapter('react'),
    vue: adapter('vue'),
    configuration:
      pick('The same options work with both adapters.', '两个适配器共用一组选项。') +
      h('Hybrid mode', '混合模式') +
      fence('ts', "pages({ staticScopes: ['/docs/'], hydrate: ['/calculator/'] })") +
      pick(
        'Use this when the calculator exists and unknown documentation URLs must return 404. By default pages() keeps your root SPA.',
        '已有计算器页面、且希望文档目录下的未知 URL 返回 404 时使用该配置。默认 pages() 保留根 SPA。',
      ) +
      h('Static site', '纯静态站') +
      fence('ts', "pages({ mode: 'static', dir: 'src/pages' })") +
      pick(
        'A static build needs at least one page. Omit spa and staticScopes.',
        '纯静态模式至少需要一个页面。请省略 spa 和 staticScopes。',
      ) +
      h('Page directory', '页面目录') +
      configNotes +
      h('Add MDX', '使用 MDX') +
      pick(
        'Install the optional compiler in your app and enable MDX on the React or Vue adapter.',
        '在应用中安装可选的编译器，然后在 React 或 Vue 适配器中启用 MDX。',
      ) +
      fence('sh', 'npm install -D @mdx-js/rollup@^3.1.0') +
      fence('ts', 'pages({ mdx: true })') +
      pick(
        "If your Vite config already compiles MDX, keep that plugin and use `mdx: 'external'`. See the ",
        "如果项目的 Vite 配置已有 MDX 编译插件，保留原插件并设置 `mdx: 'external'`。详见",
      ) +
      makeLink('api', pick('MDX options', 'MDX 选项')),
    routing:
      pick(
        'Use the router for views inside your app. Use normal document links to cross into static pages.',
        'SPA 内部视图继续由 Router 切换。前往静态页时使用普通链接，加载新文档。',
      ) +
      h('Static wins', '静态页面优先') +
      pick(
        'With `pages()`, a generated page takes precedence over the root SPA. Unknown HTML paths fall back to the SPA unless a static scope reserves them.',
        '使用 `pages()` 时，生成的静态页优先于根 SPA。未知 HTML 路径会回退至 SPA，静态专区除外。',
      ) +
      fence('tsx', "<a href={import.meta.env.BASE_URL + 'help/'}>Help</a>") +
      h('Limit SPA fallback', '限制 SPA 范围') +
      fence('ts', "pages({ spa: { scope: '/app/' } })") +
      pick(
        'Configure the router’s base separately. Serve `app/index.html` for deep links under `/app/`. A static homepage can own `/`.',
        '单独设置路由器的 base。将 `/app/` 下的深链接回退到 `app/index.html`。静态首页可占用 `/`。',
      ) +
      h('Static hosts', '静态托管') +
      pick(
        'On hosts without rewrite rules, use HashRouter for the SPA demo. The browser requests one real HTML file and handles the fragment locally.',
        '托管平台不支持自定义重写时，可为演示应用使用 HashRouter。浏览器请求真实 HTML，片段由客户端处理。',
      ),
    data:
      pick(
        'Put build-time code in a sibling .data.ts module.',
        '将构建时代码放在页面旁边的同名 .data.ts 模块中。',
      ) +
      h('Fixed page', '固定页') +
      fence(
        'ts',
        "// src/static-pages/help.data.ts\nexport function load() {\n  return { head: { title: 'Help' } }\n}",
      ) +
      h('Dynamic paths', '动态路径') +
      fence(
        'ts',
        "// src/static-pages/blog/[slug].data.ts\nexport function getStaticPaths() {\n  return ['first', 'second'].map(slug => ({\n    params: { slug }, props: { slug }, head: { title: slug },\n  }))\n}",
      ) +
      pick(
        'Pair it with a [slug].tsx or [slug].vue component that accepts slug. See the ',
        '搭配接收 slug 参数的 [slug].tsx 或 [slug].vue 组件使用。参见',
      ) +
      makeLink('blog', pick('complete blog', '完整博客')) +
      pick('.', '。') +
      h('Data rules', '数据约束') +
      rules,
    blog: blog
      .replace('<!-- sidepages:blog -->', h('Source files', '源码'))
      .replace('<!-- /sidepages -->', h('Preview', '预览')),
    hydration:
      hydration
        .replace('```tsx', h('React', 'React') + '```tsx')
        .replace('```vue', h('Vue', 'Vue') + '```vue') +
      h('Live example', '实际体验') +
      '[' +
      pick('Open the calculator', '打开计算器') +
      '](' +
      href(zh, 'demo/calculator/') +
      ')',
    deployment:
      body(zh ? deployZH : deployEN) +
      h('GitHub Pages', 'GitHub Pages') +
      pick(
        'Set Vite base to `/your-repo/` for a project site. Upload the contents of dist. Use a real directory index and hash navigation for any demo SPA. Publish 404.html for missing paths.',
        '项目站点的 Vite base 设为 `/仓库名/`。上传 dist 内容。演示应用采用真实目录首页和哈希导航，缺失路径使用 404.html。',
      ),
    api: body(zh ? apiZH : apiEN),
    migration: body(zh ? migrateZH : migrateEN),
    troubleshooting:
      pick(
        'Inspect the production build first. Development includes the Vite client.',
        '先检查生产构建。开发环境会包含 Vite 客户端。',
      ) +
      h('The SPA opens instead of a document', '链接进入了 SPA') +
      pick(
        'Use a native anchor. Check the Vite base, generated URLs and host rewrite order.',
        '使用原生链接。检查 Vite base、生成的 URL 和托管重写顺序。',
      ) +
      h('Unknown hydrate target', '找不到水合页面') +
      pick(
        'Pick a concrete path from sidepages.json. Include the trailing slash and omit the deployment base.',
        '从 sidepages.json 中选择具体地址，保留末尾斜杠并省略部署前缀。',
      ) +
      h('window is not defined', 'window is not defined') +
      pick(
        'Defer browser-only imports to useEffect or onMounted on a hydrated page. Top-level imports can also touch the DOM.',
        '将浏览器专属模块移到水合后的 useEffect 或 onMounted 中加载。模块顶层导入也可能访问 DOM。',
      ),
    site:
      pick(
        'This site runs SidePages ' + version + '. The following is its actual Vite configuration.',
        '本站使用 SidePages ' + version + '。以下配置直接读取自本站源码。',
      ) +
      h('Vite configuration', 'Vite 配置') +
      fence('ts', config) +
      h('Inspect the build', '验证产物') +
      pick(
        'Disable JavaScript and reload the home page. In Network, filter by JS. Then enable scripts and compare the calculator and dashboard. The dashboard uses HashRouter so refreshing needs no server rewrite.',
        '禁用 JavaScript 后刷新首页，在网络面板筛选 JS。恢复脚本后对比计算器和控制台。控制台使用 HashRouter，刷新无需服务器重写。',
      ) +
      '\n\n[' +
      pick('Open the route manifest', '查看路由清单') +
      '](' +
      href(false, 'sidepages.json') +
      ')',
  }
}

let highlighter: ReturnType<typeof createHighlighter> | undefined
export async function documentation(zh: boolean): Promise<StaticPath<Article>[]> {
  const high = await (highlighter ??= createHighlighter({
    themes: ['github-dark'],
    langs: ['ts', 'tsx', 'vue', 'js', 'sh'],
  }))
  const md = new MarkdownIt({
    html: false,
    highlight: (code, lang) =>
      high.codeToHtml(code, {
        lang: lang || 'text',
        theme: 'github-dark',
        colorReplacements: { '#6a737d': '#aab4be' },
      }),
  })
  const pages = source(zh)
  return chapters.map(([slug]) => {
    const raw = pages[slug]
      .replaceAll('](../../examples/', '](' + repo + '/blob/' + tag + '/examples/')
      .replaceAll('](../../README.md)', '](' + href(zh) + ')')
      .replaceAll('](quick-start.md)', '](' + doc(zh, 'getting-started') + ')')
      .replaceAll('](deployment.md)', '](' + doc(zh, 'deployment') + ')')
      .replaceAll('](api.md)', '](' + doc(zh, 'api') + ')')
    const toc: Article['toc'] = []
    const tokens = md.parse(raw, {})
    tokens.forEach((token, i) => {
      if (token.type === 'heading_open') {
        const id = 'part-' + (toc.length + 1)
        token.attrSet('id', id)
        toc.push({ id, text: tokens[i + 1].content })
      }
      if (token.type === 'fence' && !token.info) throw Error('Missing language in ' + slug)
    })
    const html = md.renderer.render(tokens, md.options, {})
    return { params: { slug }, props: { zh, slug, html, toc } }
  })
}
