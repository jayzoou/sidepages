# SidePages 1.1 API 参考

[English](../en/api.md) · [快速开始](quick-start.md)

`pages()` 保留原 SPA，默认扫描 `src/static-pages/`。例如 `help.tsx` 或 `help.vue` 生成 `dist/help/index.html`，访问 `/help/` 即可阅读，默认无需应用 JS。

```ts
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default {
  plugins: [react(), pages()],
}
```

Vue 改用 `sidepages/vue` 和 `[vue(), pages()]`。两个入口都默认导出 `pages(options?: Options): Plugin`，只需在框架插件后注册一次。已有 Router 路由继续由客户端渲染。

## 常用配置

用下列写法替换 `pages()`，多个选项可写在同一个对象中。

| 目标 | 写法 |
| --- | --- |
| 从其他目录读取页面 | `pages({ dir: 'pages' })` |
| 仅为已有的计算器页开启交互 | `pages({ hydrate: ['/calculator/'] })` |
| 缺失的帮助文章返回 404 | `pages({ staticScopes: ['/help/'] })` |
| 仅在应用目录回退到 SPA | `pages({ spa: { scope: '/app/' } })` |
| 同时扫描 MDX（需编译器） | `pages({ mdx: true })` |
| 构建纯静态站 | `pages({ mode: 'static' })` |

`mode` 默认 `'hybrid'`。使用 `'static'` 时至少生成一个页面，省略 `spa` 和 `staticScopes`，仍可开启水合。`dir` 是相对 Vite 根目录的子目录路径，设置后替换默认目录。

## 路由与 404

假设只生成了 `/help/`。比较三种配置下直接访问各路径的结果。

- **默认** · `spa.scope` 为 `'/'`，`staticScopes` 为 `[]`，未知 HTML 路径进入 SPA。
- **帮助区** · 设置 `staticScopes: ['/help/']`，帮助区缺失的页面返回 404。
- **应用区** · 设置 `spa: { scope: '/app/' }`，仅 `/app/` 及其子路径进入 SPA。

| 路径 | 默认 | 帮助区 | 应用区 |
| --- | --- | --- | --- |
| `/help/` | HTML | HTML | HTML |
| `/help/missing/` | SPA | 404 | 404 |
| `/dashboard` | SPA | SPA | 404 |
| `/app/dashboard` | SPA | SPA | SPA |

静态页优先。范围按完整路径段匹配。非根 SPA 范围不能与静态页或静态范围重叠，也不能占用 `/api/`、`/assets/` 或 Vite 内部路径。单独设置 Router 的 base。从 SPA 用普通 `<a>` 进入静态页，生产环境按[部署指南](deployment.md)配置回退。

## 按页水合

水合让已有 HTML 恢复整页交互。`hydrate` 默认 `false`，`[]` 也关闭水合。`true` 选中所有普通静态页，`string[]` 精确选择已生成的 URL。SPA 和独立的 `404.html` 不参与水合。

先[创建计算器页面](guide.md#hydration)，再为它开启水合。下面的配置还会让缺失的帮助文章返回 404。

```ts
pages({
  staticScopes: ['/help/'],
  hydrate: ['/calculator/'],
})
```

假设 Vite `base` 为 `'/site/'`，浏览器访问 `/site/calculator/`，配置仍写 `'/calculator/'`。

- 从 `dist/sidepages.json` 的 `pages` 复制路径，保留尾斜杠，去掉 base、查询和片段。`'/calculator'` 或不存在的页面会导致构建失败。
- 动态页填写展开后的 `'/blog/first/'`。模板 `'/blog/[slug]/'` 和通配符无法选择一组页面。
- SPA 的 Router、状态和插件不会自动挂载到水合页。所有水合 props 都公开，必须能无损地通过 JSON 序列化和还原。

## 页面与数据

以下文件位于页面目录。React 使用 `.tsx` 或 `.jsx`，Vue 使用 `.vue`。组件默认导出。

| 文件 | 作用 |
| --- | --- |
| `help.tsx` | 生成 `/help/` |
| `help.data.ts` | 可选，导出 `load()` |
| `blog/[slug].tsx` | 每个 slug 生成一个页面 |
| `blog/[slug].data.ts` | 必需，导出 `getStaticPaths()` |
| `404.tsx` | 生成错误文档 `404.html` |

```ts
// src/static-pages/help.data.ts
export function load() {
  return { head: { title: '帮助中心' } }
}
```

```ts
// src/static-pages/blog/[slug].data.ts
export function getStaticPaths() {
  return [{
    params: { slug: 'first' },
    props: { title: '第一篇' },
  }]
}
```

第二例生成 `/blog/first/`。`params` 决定路径，每个参数为未编码的非空单段字符串。组件只收到 `props`，此处为 `{ title: '第一篇' }`。两个函数均可异步，每个数据模块每次构建执行一次，超时 30 秒。

| 返回类型 | 字段 |
| --- | --- |
| `load()` → `PageData<Props>` 或 `HeadOnly` | `{ props, head? }` 或 `{ head }` |
| `getStaticPaths()` → `StaticPath<Props>[]` | 每项为 `{ params, props, head? }` |

`Props` 为对象，`params` 为 `Record<string, string>`。数据文件中的 `head` 逐字段覆盖页面元数据。

## 文档与元数据

用 `pages({ document: { lang: 'zh-CN' } })` 设置全站语言。`document` 还接受 `viewport` 和 `icon` 字符串，组件中的声明优先。单页通过 `head` 覆盖元数据。

```ts
interface PageHead {
  lang?: string
  robots?: string
  title?: string
  description?: string
  canonical?: string
}
```

`icon` 和 `canonical` 使用 HTTP(S) URL 或包含部署 base 的根相对路径，例如 `/site/icon.svg`。水合时避免在组件和配置中重复声明同一个标签。

## MDX 与布局

`mdx` 默认 `false`。执行 `npm install -D @mdx-js/rollup@^3.1.0`，启用 `pages({ mdx: true })` 后，`src/static-pages/faq.mdx` 生成 `/faq/`。只编译可信源码。已有 MDX 插件时使用 `mdx: 'external'`，Vue 外部编译器需设置 `jsxImportSource: 'vue'`。

目录扫描支持以下选项，普通组件也可使用。

| 选项 | 作用 |
| --- | --- |
| `indexNames` | 只读字符串数组，指定目录首页文件名，不含扩展名。默认识别 `index`，MDX 另识别 `Index`。自定义列表作用于所有类型 |
| `wrap` | 相对 Vite 根目录的模块路径，默认导出 `({ path, Page }) => Component` |
| `resolvePage({ path, source })` | 每个模板同步调用一次。返回 `{ head?, wrap? }` 覆盖配置，`undefined` 沿用默认值，`false` 跳过文件 |

`source` 相对 Vite 根目录。`path` 不含 base，错误页使用 `/404.html`。动态页的回调和包装函数收到 `/blog/[slug]/` 这样的模板路径，逐页数据由 `getStaticPaths()` 提供。

## 显式入口

将帮助页映射到 `/support/`，跳过目录扫描。Vue 使用 `.vue`。

```ts
pages({
  entries: () => [{
    path: '/support/',
    source: 'src/static-pages/help.tsx',
  }],
})
```

`entries()` 返回 `readonly PageEntry[]` 或对应的 Promise。每项包含 `path`、`source`，可选 `wrap` 和 `head`。`path` 是带首尾斜杠的规范编码路径，省略 base、查询和片段。`source` 和 `wrap` 相对 Vite 根目录。

构建只调用一次。开发时增删文件会重新枚举。自 1.1.3 起，独立 `spa.scope` 之外的文档未命中缓存也会复查。回调应轻量且可重复执行。

`entries` 可搭配 `mdx`，与顶层 `dir`、`indexNames`、`wrap`、`resolvePage` 互斥。需要同名数据模块、动态模板或专用 404 时使用目录扫描。

## 构建报告与缓存

`onPagesResolved(pages)` 在构建时接收 `readonly ResolvedPage[]`，可返回 Promise。每项含 `path`、`source`、HTML 文件 `output`、水合入口 `entry`、直接静态依赖 `imports`、含源模块的静态可达 `chunks` 和有序 `css`。产物相对 `outDir`。无水合时 `entry` 为 `null`，两个 JS 列表为空。报告独立于部署清单。

| 选项 | 默认行为与用法 |
| --- | --- |
| `mdxCache` | 默认 `true`，仅缓存构建时的内置 MDX 编译结果 |
| `renderCache` | 默认关闭。输出稳定的页面可设非空版本键，如 `'content-v1'`。外部输入变化时更新键 |
| `renderBatchSize` | 默认自动。正整数指定每批页数，`false` 关闭渲染线程和 Vue 编译隔离 |

详见[高级构建配置](guide.md#build-options)。

## 部署

```ts
import {
  staticHandler,
  apacheRules,
} from 'sidepages/deploy'
```

`dist/sidepages.json` 的类型是 `Manifest`。部署端需使用同一次可信构建的清单和公开文件。Vite `base` 使用 `/` 或 `/site/` 等绝对路径。`pages` 的键不含 base，值为已解码的输出相对路径。

```ts
interface Manifest {
  version: 1
  base: string
  pages: Record<string, string>
  staticScopes: string[]
  spa: { scope: string; fallback: string } | null
  notFound: string | null
}
```

- `staticHandler(site: Manifest, read: ReadAsset)` 返回 `(request: Request) => Promise<Response | null>`。返回 `null` 时交给宿主，清单声明的页面缺失时抛错。
- `ReadAsset` 接收 `file: string`，按文件名精确读取，返回带 MIME 类型的 `Response`，文件缺失时返回 `null`，支持 Promise。
- `apacheRules(site: Manifest): string` 生成 Apache 2.4 目录规则，要求简单 ASCII base 与回退路径，文件由调用方写入。

## 导入与兼容性

使用 ESM。`sidepages/react` 和 `sidepages/vue` 均导出 `Options`、`PageHead`、`PageData`、`HeadOnly`、`StaticPath`、`PageEntry` 和 `ResolvedPage` 类型。`Manifest`、`ReadAsset` 从 `sidepages/deploy` 导入。

1.x 保持公共导入路径、类型、默认行为与清单版本兼容。根入口 `sidepages`、内部模块、虚拟 ID、文件哈希、诊断事件和报错原文不属于公共 API。
