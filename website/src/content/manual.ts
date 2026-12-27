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
  const makeLink = (slug: Chapter, label: string) => '[' + label + '](' + doc(zh, slug) + ')'
  const api = zh ? apiZH : apiEN
  const install = between(readme, pick('## Quick start', '## 快速开始'), '### React')
  const snippets = (kind: 'react' | 'vue') =>
    between(readme, '<!-- sidepages:' + kind + ' -->', '<!-- /sidepages -->')
  const checkerGuide =
    '[' +
    pick('Route checker guide', '检查器使用指南') +
    '](' +
    repo +
    '/blob/' +
    tag +
    '/docs/check-routes' +
    (zh ? '.zh-CN' : '') +
    '.md)'
  const checkerDownload = '[GitHub Release](' + repo + '/releases/tag/' + tag + ')'
  const check =
    h('Build and preview', '构建和预览') +
    fence('sh', 'npx vite build\nnpx vite preview') +
    pick(
      'Open `/help/` with JavaScript off. The heading comes from `dist/help/index.html`. Re-enable JavaScript and refresh an existing SPA route.',
      '禁用 JavaScript 后打开 `/help/`，标题来自 `dist/help/index.html`。重新启用脚本，再刷新已有的 SPA 路由。',
    ) +
    '\n\n' +
    pick(
      'Use `<a href="/help/">` to leave the SPA. For subdirectories and production rewrites see ',
      '从 SPA 用 `<a href="/help/">` 进入静态页。子目录部署和生产回退规则见',
    ) +
    makeLink('routing', pick('Routing and SPA', '路由与 SPA')) +
    pick('.', '。')
  const adapter = (kind: 'react' | 'vue') => {
    const [config, page] = snippets(kind).split(/\n\n(?=```(?:tsx|vue)\n)/)
    if (!page) throw Error('Expected two adapter snippets')
    return (
      pick(
        'Keep the SPA entry. Register `pages()` after the official plugin in your existing Vite config.',
        '保留 SPA 入口和已有的 Vite 配置，在官方框架插件后注册 `pages()`。',
      ) +
      fence('sh', 'npm install -D sidepages') +
      h('Register the plugin', '注册插件') +
      config +
      h('Create a page', '创建页面') +
      page +
      check +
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
  const configNotes = between(guide, zh ? '## 配置' : '## Choose page URLs', '<a id="hydration"></a>')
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
        'Add `/help/` without changing the SPA entry or router. Existing router views stay client-rendered. ',
        '保留 SPA 入口和路由，新增独立的 `/help/`。已有路由继续由客户端渲染。',
      ) +
      makeLink('choosing', pick('When to use SidePages', '了解适用场景')) +
      h('Install', '安装') +
      install +
      h('React', 'React') +
      snippets('react') +
      h('Vue', 'Vue') +
      snippets('vue') +
      check +
      '\n\n' +
      makeLink('api', pick('Common options', '常用配置')) +
      ' · ' +
      makeLink('hydration', pick('Add interactivity', '为页面添加交互')) +
      ' · ' +
      makeLink('blog', pick('Build a standalone blog', '创建独立博客')),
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
      h('Page directory', '页面目录') +
      configNotes.replace(/^### /gm, '## ') +
      '\n\n' +
      guide.split('<a id="build-options"></a>')[1].trim(),
    routing:
      pick(
        'Use the router inside your app and a native link to open a static document. Include Vite’s `base` when hosting under a subdirectory.',
        '应用内部用 Router 切换视图，进入静态页用原生链接。子目录部署时链接需要包含 Vite 的 `base`。',
      ) +
      fence('tsx', "<a href={import.meta.env.BASE_URL + 'help/'}>Help</a>") +
      h('Check existing routes', '检查原有路由') +
      pick(
        'Open an existing route from the app, then refresh it and compare the content. A static page at the same URL wins on a direct visit. If the app uses `/#/settings`, keep the SPA at the root. The server never sees the fragment. Exclude static pages from service worker navigation fallbacks.',
        '先从应用内进入一个旧页面，再刷新并核对内容。同名静态页会在直接访问时优先返回。若应用使用 `/#/settings`，请保留根目录的 SPA 首页，服务器收不到井号后的内容。使用 Service Worker 时，请将静态页排除在导航回退范围外。',
      ) +
      h('Detect conflicts before deployment', '部署前发现冲突') +
      pick('Download `sidepages-check.mjs` and `SHA256SUMS` from ', '从 ') +
      checkerDownload +
      pick(
        '. Verify the checksum, then put the script in `tools/`. Only the plugin ships on npm. Save concrete URLs in `routes.json`, without the Vite base. This example protects a settings screen and a public help page.',
        ' 下载 `sidepages-check.mjs` 和 `SHA256SUMS`，校验后把脚本放进 `tools/`。npm 只发布插件。请将具体地址写入 `routes.json`，省略 Vite 的部署前缀。下面的示例保护原有设置页和新增的帮助页。',
      ) +
      fence(
        'json',
        JSON.stringify(
          {
            routes: [
              {
                url: '/settings',
                expect: 'spa',
                view: { selector: 'main h1', text: pick('Settings', '设置') },
              },
              { url: '/help/', expect: 'static', hydrate: false },
            ],
          },
          null,
          2,
        ),
      ) +
      fence('sh', 'npm run build\nnode tools/sidepages-check.mjs --dist dist --routes routes.json') +
      pick(
        'The offline check compares routing with the build manifest. For a live check, see ',
        '离线检查会对照构建清单判断路径归属。线上验证见',
      ) +
      makeLink('deployment', pick('deployment', '部署')) +
      ' · ' +
      checkerGuide +
      h('Routing and 404s', '路由与 404') +
      between(api, pick('## Routing and 404s', '## 路由与 404'), pick('## Page hydration', '## 按页水合')) +
      h('Production fallback', '生产环境的回退文件') +
      pick(
        'Read `spa.fallback` in `dist/sidepages.json`. A root SPA normally uses `index.html`. With a static homepage it uses `__spa.html`. A SPA under `/app/` uses `app/index.html`. On hosts without rewrites, use a hash router for the SPA.',
        '以 `dist/sidepages.json` 的 `spa.fallback` 为准。根 SPA 默认回退到 `index.html`，有静态首页时改为 `__spa.html`。限定在 `/app/` 的 SPA 回退到 `app/index.html`。托管平台不支持重写时，可为 SPA 使用哈希路由。',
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
        .replace(/^### /gm, '## ')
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
      h('When HTTP 200 shows the wrong page', '返回 HTTP 200 却显示错页') +
      pick('Use the example in ', '请先按') +
      makeLink('routing', pick('Routing and SPA', '路由与 SPA')) +
      pick(
        '. Run against a trusted host with the exact build you uploaded. Supply only the origin, even for a subdirectory. For the optional browser check, install Chromium and playwright-core.',
        '准备脚本和地址表。用实际上传的构建目录检查可信站点。即使部署在子目录，`--origin` 也只填协议、主机和可选端口。以下命令启用了可选的浏览器检查。',
      ) +
      fence(
        'sh',
        'npm install -D playwright-core\nnpx playwright-core install chromium\nnode tools/sidepages-check.mjs --routes routes.json --dist dist --origin https://staging.example.org --browser',
      ) +
      pick(
        'HTTP checks compare the files delivered by the server. Browser checks open and reload routes with a `view`. For async screens, choose a `ready` selector and assert distinctive body text. Keep separate tests for sign-in and clicks. ',
        'HTTP 检查核对服务器返回的文件。浏览器会直接打开并刷新配置了 `view` 的页面。异步页面可用 `ready` 等待数据加载完成，再断言有辨识度的正文。登录和点击仍需单独测试。参阅',
      ) +
      checkerGuide +
      h('GitHub Pages', 'GitHub Pages') +
      pick(
        'Set Vite base to `/your-repo/` for a project site. Upload the contents of dist. Use a real directory index and hash navigation for any demo SPA. Publish 404.html for missing paths.',
        '项目站点的 Vite base 设为 `/仓库名/`。上传 dist 内容。演示应用采用真实目录首页和哈希导航，缺失路径使用 404.html。',
      ),
    api: body(api),
    migration: body(zh ? migrateZH : migrateEN),
    troubleshooting:
      pick(
        'Inspect the production build first. Development includes the Vite client.',
        '先检查生产构建。开发环境会包含 Vite 客户端。',
      ) +
      h('A correct title but the wrong content', '标题正确但正文不对') +
      pick(
        'Compare the direct visit and reload with the in-app view. Add a body assertion to the route checks and inspect unexpected CDN changes before allowing a difference. ',
        '对比应用内跳转、直接访问和刷新后的页面。为关键路由补充正文断言。遇到部署差异时，先确认 CDN 改写了哪些文件。参阅',
      ) +
      checkerGuide +
      h('The SPA opens instead of a document', '链接进入了 SPA') +
      pick(
        'Use a native anchor. Check the Vite base, generated URLs and host rewrite order.',
        '使用原生链接。检查 Vite base、生成的 URL 和托管重写顺序。',
      ) +
      h('A new page shows a 404 or the SPA in dev', '开发时新增页面返回 404 或显示 SPA') +
      pick(
        'If Vite misses a file addition during startup, reload the new URL. Since 1.1.3, SidePages rechecks a missing page before returning a cached 404 or the SPA. Verify the page text even on HTTP 200. If the SPA still opens, check the scan directory or the path and source returned by `entries()`, and make sure the URL is outside any dedicated `spa.scope`. Keep `entries()` fast and safe to call repeatedly.',
        'Vite 启动时可能漏掉文件新增事件。请刷新新页面的地址。自 1.1.3 起，SidePages 在返回缓存的 404 或回退到 SPA 前会复查未命中的页面。即使状态码为 200，也要核对正文。若仍显示 SPA，请核对扫描目录或 `entries()` 返回的路径和源文件，确认地址未落入独立的 `spa.scope`。请保持 `entries()` 轻量且可重复执行。',
      ) +
      h('A blank SPA on Windows', 'Windows 下 SPA 白屏') +
      pick(
        'If you see `Windows 8.3 short path`, stop Vite. Run the command below from the project directory. Reopen the terminal at the full path it prints and check the Vite root and config paths. Restart development and rebuild from there. Opening an affected build in a different preview directory cannot repair duplicate React modules. Test a deep link, reload it and use the controls.',
        '看到 `Windows 8.3 short path` 时，先停止 Vite。在项目目录执行下方命令，使用输出的完整路径重新打开终端，检查 Vite 根目录和配置文件路径。重新启动开发服务器并重新构建。仅切换预览目录无法修复产物中重复打包的 React 模块。请直接访问原 SPA 的深链接，刷新并检查交互。',
      ) +
      fence('sh', `node -p "require('node:fs').realpathSync.native(process.cwd())"`) +
      h('MDX still shows the previous text', 'MDX 仍显示上次保存的正文') +
      pick(
        'Save the file and reload the page. Since 1.2.1 the dev server checks the MDX source on each page request, even if the file watcher misses a save. If you see `MDX changed repeatedly`, let your editor or generator finish writing before refreshing. Changes in imported components still rely on Vite file events.',
        '保存文件后刷新页面。自 1.2.1 起，即使监听漏掉了保存事件，开发服务器也会在收到页面请求时复核 MDX 源文件。若出现 `MDX changed repeatedly`，请等待编辑器或生成器完成写入后再刷新。导入组件的更新仍依赖 Vite 文件监听。',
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
      ) +
      h('A deployment check returns 503', '部署检查遇到 503') +
      pick(
        'Save the first response’s UTC time, path, request ID, cache headers and body digest. Omit cookies, query strings and page content. A later 200 alone cannot confirm recovery. Compare the response with the deployed build and check distinctive page text after a reload.',
        '先保留首次异常的 UTC 时间、路径、请求 ID、缓存响应头和正文摘要。日志中去掉 Cookie、查询参数和正文。复查得到 200 后，还要与部署产物比对，并在刷新后检查能识别该页面的正文。',
      ) +
      '\n\n' +
      pick(
        'This site’s GitHub Pages workflow retries a direct document GET once for 502, 503 or 504 when it expects 200 and the wait is at most ten seconds. A failed script, a wrong stylesheet or a different page still fails verification. This policy applies only to this site’s tests.',
        '本站的 GitHub Pages 验收只在预期 200 的文档 GET 直接返回 502、503 或 504，且等待时间不超过十秒时复查一次。脚本加载失败、样式表不符或页面内容错误都会导致验收失败。这套规则仅用于本站测试。',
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
    langs: ['ts', 'tsx', 'vue', 'js', 'sh', 'json'],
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
      .replaceAll('](guide.md#hydration)', '](' + doc(zh, 'hydration') + ')')
      .replaceAll('](guide.md#build-options)', '](' + doc(zh, 'configuration') + '#build-options)')
      .replaceAll('](api.md)', '](' + doc(zh, 'api') + ')')
    const toc: Article['toc'] = []
    const tokens = md.parse(raw, {})
    tokens.forEach((token, i) => {
      if (token.type === 'heading_open') {
        const text = tokens[i + 1].content
        const id =
          text === (zh ? '高级构建配置' : 'Advanced build settings')
            ? 'build-options'
            : 'part-' + (toc.length + 1)
        token.attrSet('id', id)
        toc.push({ id, text })
      }
      if (token.type === 'fence' && !token.info) throw Error('Missing language in ' + slug)
    })
    const html = md.renderer.render(tokens, md.options, {})
    return { params: { slug }, props: { zh, slug, html, toc } }
  })
}
