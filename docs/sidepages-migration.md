# jayzou.me 从 vite-react-static 迁到 SidePages

[1.1 优化方案](./sidepages-1.1-plan.md) · [本地验证记录](./validation-1.1-dev.zh-CN.md) · [1.1.0 API](./zh-CN/api.md) · [正式包验证](./validation-1.1-final.zh-CN.md)

本站用 React Router 管理导航，35 个 URL 都需要交互。1.0.1 构建时要生成 35 份临时 TSX。第一版开发包用 `entries()` 移除了这批中间文件。1.1.0-dev.1 进一步移除了手动枚举和路径转换。两个开发包均通过博客副本验证，当时原站和官网的正式依赖保持 1.0.1。详见[原生 MDX 验收](./validation-1.1-mdx.zh-CN.md)。

| 对照项 | vite-react-static 0.1.2 | SidePages 1.0.1 | 1.1.0-dev.0 | 1.1.0-dev.1 |
| --- | ---: | ---: | ---: | ---: |
| MDX 页面 / 历史跳转 | 35 / 64 | 35 / 64 | 35 / 64 | 35 / 64 |
| 已发布文章 / 知识分片 | 25 / 7 | 25 / 7 | 25 / 7 | 25 / 7 |
| 共享 JS / CSS，KiB gzip | 100.5 / 6.7 | 97.5 / 6.7 | 97.5 / 6.7 | 97.5 / 6.7 |
| 临时 TSX | 不适用 | 35 | 0 | 0 |
| 构建端枚举 MDX | 原工具 | 博客脚本 | 博客脚本 | SidePages |

前两列来自博客迁移记录。首次迁移还升级了 Vite、React 插件和 UnoCSS。资源数字按产物的静态依赖统计，无法单独归因于框架，也不能用来推算页面加载时间。

## 1.1.0 正式包验证方案

官网已固定 1.1.0，博客在独立副本验证，原工作区保留 1.0.1。继续使用外部 MDX 管线，移除 35 份临时 TSX，由 SidePages 扫描 MDX，保留 Shiki、公式和站点路由。对照 1.0.1 的清单、静态正文、元数据和历史跳转。另在副本启用 `renderCache: 'site-test-v1'`，修改一篇 MDX 后重建，再恢复原文件并验证全部正文。补丁不包含这个测试键，真实站点若启用缓存，需管理构建图外的输入。

## 先试本地示例

在本仓库运行 `npm ci` 后，选用 `npm run dev:mdx` 或 `npm run dev:vue-mdx`。在首页点击计数器，再访问 `/help/`。执行 `npm run test:examples` 会构建全部示例并在 Chromium 中检查React MDX、Vue MDX 和 Vue 显式入口示例的开发服务与生产预览。检查生产帮助页的脚本请求时需使用 preview，开发服务会注入 Vite 客户端。

- [React + MDX 配置](../examples/react-mdx/vite.config.ts) 使用 `mdx: true` 和可选的 `@mdx-js/rollup`。[包装模块](../examples/react-mdx/src/site.tsx) 在服务端创建 MemoryRouter，浏览器使用 BrowserRouter。静态帮助页通过普通链接访问。
- [Vue + MDX](../examples/vue-mdx/vite.config.ts) 直接渲染函数型默认导出。[首页](../examples/vue-mdx/pages/Index.mdx) 引用带作用域样式的 Vue 计数器。
- [Vue 显式入口](../examples/vue-entries/vite.config.ts) 展示异步枚举、单文件组件和按页水合。[包装模块](../examples/vue-entries/src/site.ts) 使用同一组参数。

## 迁移博客

在现有博客 Vite 配置中保留 `@mdx-js/rollup`、GFM、KaTeX、Shiki、标题、表格、图片与文章记录插件。下面的脚本使用 `mdx: 'external'`，沿用该编译链。12 个大写 `Index.mdx` 自动映射到目录首页，含空格的路径由 SidePages 编码。保留客户端导航使用的 `pagePathToRoute`。

```js
import { writeFile } from 'node:fs/promises'
import pages from 'sidepages/react'
import { build, normalizePath } from 'vite'
import { getArticleEntry, getPageMetadata } from '../src/content/catalog.ts'

const sources = {}
const site = pages({
  mode: 'static',
  dir: 'pages',
  mdx: 'external',
  hydrate: true,
  document: {
    lang: 'zh-CN',
    icon: '/favicon.svg',
    viewport: 'width=device-width, initial-scale=1.0, viewport-fit=cover',
  },
  wrap: 'src/site.ts',
  resolvePage({ path }) {
    const { noindex, ...head } = getPageMetadata(path)
    const published = getArticleEntry(path)?.article.status === 'published'
    return {
      ...(published && { wrap: 'src/reader.ts' }),
      head: noindex ? { ...head, robots: 'noindex' } : head,
    }
  },
  onPagesResolved(rows) {
    for (const { path, source, entry, chunks } of rows) {
      if (!entry || chunks.length !== 1) throw new Error('Unexpected client chunks for ' + path)
      sources[source] = { file: chunks[0] }
    }
  },
})

const { output } = await build({ plugins: [site] })
// The site also preloads the shared router and, on articles, the reading layout.
for (const chunk of output) {
  if (chunk.type !== 'chunk') continue
  for (const file of ['src/component/ArticleLayout.tsx', 'src/main.tsx']) {
    if (chunk.moduleIds.some(id => normalizePath(id).endsWith('/' + file))) {
      sources[file] = { file: chunk.fileName }
    }
  }
}
await writeFile('dist/.vite/pages.json', JSON.stringify(sources, null, 2))
```

两个包装模块默认导出 `({ path, Page }) => createSite(normalizeRoute(path), Page)`，只有文章版导入 ArticleLayout 并作为第三个实参传入。其余页面由 Router 按需加载。不要在浏览器入口等待全部 MDX 导入。

- 删除临时目录、写入、清理和补 head 的步骤。保留目录规则、文章报告、知识导出及跳转脚本。64 份历史跳转文档在构建后生成，发布目录必须包含它们。
- 旧 Vite manifest 中没有以 `.mdx` 结尾的键。开发包的报告定位了全部 35 个正文模块。本站逐页断言了单个正文 chunk，通用接入需处理共享或多个 chunk。主入口和文章布局依然通过 `chunk.moduleIds` 定位。站点继续决定预加载范围。
- 需要同名数据文件、动态参数或专用 404 的项目继续用扫描模式。显式入口只接受已枚举的具体 URL。页面源模块和包装模块必须可在 Node 中执行。
- 回退到 1.0.1 时同步恢复旧锁、生成 TSX 的脚本、`pages({ mode: 'static', dir: generatedDir, hydrate: true })`、资源映射和 head 后处理，再用同次构建的站点和 API 做验证。

## 本地复测

本轮本机归档目录 `releases/1.1.0/` 包含正式包和 `jayzou-me-mdx.patch`。补丁针对博客已迁到 1.0.1 的工作区，改动两个构建脚本并增加两个包装文件。它不包含文章、依赖锁或本机绝对路径。将两份文件放在博客副本上一级目录后，可在副本中运行以下命令。先检查补丁是否适用，实际测试使用独立预览端口。

```sh
git apply --check ../jayzou-me-mdx.patch
git apply ../jayzou-me-mdx.patch
npm install --save-dev --package-lock-only ../sidepages-1.1.0.tgz
npm ci
PLAYWRIGHT_PORT=4198 PLAYWRIGHT_CHANNEL=chrome npm run check:quick
PLAYWRIGHT_PORT=4198 PLAYWRIGHT_CHANNEL=chrome npm run check
```

## npm 10 旧锁升级

以博客的原始 package.json 和 package-lock.json 副本复现。仅替换 SSG 包时，Vite 6 与 SidePages 的 Vite peer 约束冲突。一次改完所有版本后 npm 10.9.7 仍报告 `Found: @vitejs/plugin-react@4.3.4` 和 `ERESOLVE`。

以下是验证过的两阶段更新方式。先在分支中保留原锁和配置，确认这四项确实位于 devDependencies。将本地压缩包路径改成实际位置。命令针对这个项目的依赖组合。

```sh
npm pkg delete devDependencies.vite-react-static devDependencies.@vitejs/plugin-react devDependencies.vite devDependencies.unocss
npm install --package-lock-only --ignore-scripts
npm pkg set devDependencies.vite=8.4.4 devDependencies.@vitejs/plugin-react=6.3.1 devDependencies.unocss=66.14.0 devDependencies.sidepages=file:../candidate/sidepages-1.1.0-dev.0.tgz
npm install --package-lock-only --ignore-scripts
git diff -- package.json package-lock.json
npm ci
npm ls --depth=0 vite @vitejs/plugin-react unocss sidepages
```

依赖复现实验用 `npm ci --ignore-scripts` 验证求解，独立的完整博客副本使用正常 `npm ci`。无需忽略 peer 约束。迁移还要检查自定义构建插件，本站的编辑器内嵌 IIFE 使用 Rolldown 的 `codeSplitting: false`。
