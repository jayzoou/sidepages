# SidePages · 产品需求与技术设计

> Add static pages to a Vite + React or Vue app.

**1.0 历史设计**　项目名称为 **SidePages**，仓库名和 npm 包名统一使用 `sidepages`。本文保留产品目标、设计依据和分阶段路线。正式接口见 [1.0 API](zh-CN/api.md)，升级步骤见[迁移说明](zh-CN/migration.md)，测试条件和发布状态见[验收报告](validation-1.0-final.zh-CN.md)。当前产品边界、投入建议和 1.2 候选状态见[项目复盘](sidepages-1.2-review.zh-CN.md)。

**产品定位**　SidePages 是一个为 Vite 应用添加静态页面的轻量插件。开发者注册插件、添加页面文件后，原有 SPA 继续使用自己的入口和路由。访问静态页时，浏览器直接收到完整正文，默认不下载应用 JS。

[产品与范围](#product) · [接入与 API](#api) · [路径与部署](#routing) · [技术架构](#architecture) · [交付路线](#roadmap) · [性能与验收](#acceptance)

<a id="product"></a>

## 1. 产品定位与边界

### 1.1 首要用户和成功条件

| 用户任务 | 用户希望保留的部分 | 完成标准 |
| --- | --- | --- |
| 已有 SaaS 增加定价、帮助页 | SPA 入口、鉴权、React Router 或 Vue Router | 不改业务路由表。直接访问静态页能读到正文，刷新控制台仍能启动应用 |
| 官网和控制台共用仓库 | 组件库、样式、类型、构建命令 | 静态首页与 SPA 深链接互不覆盖。一次 `vite build` 交付一个 `dist/` |
| 用熟悉的组件写博客和文档 | 数据来源和内容工具由项目选择 | 一份文章模板生成多个独立 URL。禁用 JS 后仍能阅读全文、使用链接 |
| 仅少数页面需要交互 | 其余内容页的静态成本 | 开启计算器页面的水合后，文章页仍不请求框架和计算器脚本 |

**差异化假设**　已有 SPA 越依赖浏览器 SDK 和客户端状态，用户越希望只让新增页面参与构建时渲染。衡量价值时记录接入改动、额外下载量、深链接和 404 正确率。首批试用分别找一个 React SPA、一个 Vue SPA 和一个纯内容站，记录每个项目需要改动的文件与失败原因。

### 1.2 能力分层

| 能力 | 实现策略 | 发布范围 |
| --- | --- | --- |
| 混合模式 `hybrid` | 独立静态入口与现有 SPA 共用 Vite 构建。插件无须读取 SPA 路由表 | 首版默认 |
| 纯静态模式 `static` | 仅生成静态页面，插件提供默认 HTML 模板，无需 `main.tsx` | 首版 |
| 跨框架 | 一个项目选择一个适配器。先 React，后 Vue | Vue 通过同一套验收后再宣称跨框架支持 |
| 页面水合 | 仅指定页面加载自身交互入口 | 后续可选 |
| 预渲染已有 Router 路由 | 复用现有路由组件和数据加载器，需要对应适配器和服务端可执行的依赖链 | 独立实验，暂不承诺发布 |

首版不做客户端 Router、跨模式无刷新跳转、生产 SSR 服务、同页混合框架、组件级水合、专属 CLI、内置 Markdown 引擎或图片优化。普通图片导入、CSS URL、字体、`public/` 以及 Vite 的资源哈希仍须正常工作。新包不继承旧版 CLI 和客户端 API。

### 1.3 原型证据与限制

在 Vite 8.4.4、React 19、React Router DOM 7.18.8 的临时项目中，SPA 在模块顶层读取 `window.localStorage`，独立 React 页面经服务端编译输出 `help/index.html`。构建保留了 SPA 脚本，帮助页含正文且无脚本。默认预览把 `/help` 和 `/help/missing/` 都交给 SPA 并返回 200。加入针对该路径的临时规则后，前者返回 308，后者返回 404，`/dashboard` 仍返回 SPA。

上述早期原型只覆盖构建和本地 HTTP 响应。Vue、路由分流、水合、跨页资源、远程托管和规模性能的后续结果已独立归档。旧项目的单页性能和图片优化数据不作为新产品的实测值。

<a id="api"></a>

## 2. 接入体验与 API 契约

当前使用本地压缩包，见 [本地打包与接入](zh-CN/guide.md#local)。以下 registry 安装命令仅在今后正式发布后使用。

```sh
npm install -D sidepages
```

React 和 Vue 共用 `sidepages` 包，分别从 `sidepages/react` 和 `sidepages/vue` 导入对应的默认导出。下文统一使用 `pages` 作为导入名，调用 `pages()` 启用默认的混合模式。

### 2.1 给已有 React SPA 增加帮助页

保留项目已有的 React 和 `@vitejs/plugin-react` 配置，在 `react()` 后注册 SidePages。

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({
  plugins: [react(), pages({ staticScopes: ['/help/'] })],
})
```

```tsx
// src/static-pages/help.tsx
export default function Help() {
  return (
    <main>
      <title>使用帮助</title>
      <meta name="description" content="了解项目的导出流程" />
      <h1>如何导出项目</h1>
      <p>打开项目菜单，选择“导出”。</p>
      <a href="/dashboard">返回控制台</a>
    </main>
  )
}
```

保留原 `index.html`、`src/main.tsx` 和路由表。运行 `vite` 查看开发页，`vite build` 构建，`vite preview` 验证产物。示例以根路径部署。若只传 `pages()`，也可生成 `/help/`。`staticScopes` 额外声明该目录下的未知地址必须返回 404。

### 2.2 静态首页与应用专区

```ts
// 替换上例中的 pages(...)。现有路由器已配置 /app/ 前缀
pages({
  mode: 'hybrid',
  spa: { scope: '/app/' },
})
```

```text
src/static-pages/index.tsx      → dist/index.html          → /
src/static-pages/pricing.tsx    → dist/pricing/index.html  → /pricing/
src/static-pages/404.tsx        → dist/404.html            → 未命中时返回 404
原 SPA 的 index.html             → dist/app/index.html      → /app/ 和 /app/* 深链接
```

`spa.scope` 只限定文档回退范围。插件不会自动更改 Router 的 `basename` 或 history base，也不会把已有 `/dashboard` 迁移到 `/app/dashboard`。需要保留原 URL 时使用默认的根范围。

### 2.3 纯静态 Vue 站点（Vue 适配器阶段）

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import pages from 'sidepages/vue'

export default defineConfig({
  plugins: [vue(), pages({ mode: 'static', dir: 'src/pages' })],
})
```

```vue
<!-- src/pages/index.vue -->
<template>
  <main>
    <h1>产品文档</h1>
    <a href="/guide/">阅读指南</a>
  </main>
</template>
```

增加 `src/pages/guide.vue` 即生成指南页。无需安装 Vue Router。切换为混合模式时，保留原 Vue 入口并沿用第 2.1 节的路径规则。

### 2.4 博客与动态路径（数据阶段）

组件和数据文件同名。构建端只调用数据文件，页面组件接收 `props`。下面的数组也可以替换成本地 Markdown 解析结果或公开 CMS 数据。

```ts
// src/static-pages/blog/[slug].data.ts
export async function getStaticPaths() {
  const posts = [
    { slug: 'first-post', title: '第一篇文章', text: '欢迎阅读。' },
    { slug: 'getting-started', title: '快速开始', text: '先创建项目。' },
  ]
  return posts.map(({ slug, title, text }) => ({
    params: { slug },
    props: { title, text },
    head: { title, description: text },
  }))
}
```

```tsx
// src/static-pages/blog/[slug].tsx
export default function Post({ title, text }: { title: string; text: string }) {
  return <article><h1>{title}</h1><p>{text}</p></article>
}
```

生成 `/blog/first-post/` 和 `/blog/getting-started/`。Vue 版本可以用相同的 `.data.ts` 和一个声明相同 props 的 `[slug].vue`。静态路径的同名数据文件导出 `load()`，返回单个 `{ props, head? }` 或 `{ head }`。无数据页面不需要额外文件。

- 动态模板的同名数据文件必须导出 `getStaticPaths()`，每个模板每次构建调用一次。每项的 `params` 必须与文件中的参数一一对应。首期仅支持单段参数，不支持可选段和通配段。
- `head` 支持 `title`、`description`、`canonical`。按数据文件、框架页面、默认模板的优先级逐项合并并去重。缺少可信站点域名时不推断绝对 canonical。
- 数据模块及其仅服务端依赖不得进入客户端图。纯静态页只输出渲染结果。水合页仅可序列化显式返回的公开、可无损 JSON 往返的 props，转义 HTML 脚本边界。不得将密钥、会话或私人内容放入 props、head 或正文。

### 2.5 配置表

| 参数 | 形式和默认值 | 约束 |
| --- | --- | --- |
| `mode` | `'hybrid'`（默认）或 `'static'` | 混合模式需要现有 SPA 的 `index.html`。纯静态模式不产生 SPA 回退 |
| `dir` | `'src/static-pages'` | 相对 Vite root。只扫描所选适配器支持的页面扩展名 |
| `spa.scope` | `'/'` | 仅混合模式。非根范围独占该路径段及其子路径 |
| `staticScopes` | `string[]`，默认 `[]` | 仅混合模式。声明静态目录的 404 边界，不能与非根 SPA 专区重叠 |
| `hydrate` | `false`（默认）、`true` 或 `string[]` | 按具体规范路径精确匹配，不解释成 Router 表达式 |

例如 `pages({ hydrate: ['/calculator/'] })` 仅给计算器注入交互入口，不改变 SPA 的启动方式。对不存在的水合目标报错。未实现的选项应明确报错，不能静默忽略。

框架为可选 peer，选择适配器后再检查依赖。只安装 React 的项目必须能加载 `sidepages/react` 及其类型声明，只安装 Vue 的项目也必须能独立加载 `sidepages/vue` 及其类型声明。实测版本和未验证的平台见各版本验收报告。

<a id="routing"></a>

## 3. URL、请求分流与部署

### 3.1 文件映射与冲突规则

| 页面相对路径 | 规范 URL | 输出文件 |
| --- | --- | --- |
| `index.tsx` | `/` | `index.html` |
| `about.tsx` 或 `about/index.tsx` | `/about/` | `about/index.html` |
| `docs/guide.tsx` | `/docs/guide/` | `docs/guide/index.html` |
| `blog/[slug].tsx`，参数为 `hello` | `/blog/hello/` | `blog/hello/index.html` |
| 根目录的 `404.tsx` | 错误文档 | `404.html` |

Vue 文件采用相同规则。页面目录中的 `.data.ts`、测试文件、以 `_` 或 `.` 开头的路径段不生成页面。共享组件建议放在页面目录之外。

- 文件映射使用项目内路径，部署时再加 Vite `base`。首版支持 `/` 和 `/site/` 等绝对路径前缀。若部署在 `/site/`，应用内配置仍写 `/help/`，访问地址为 `/site/help/`，输出仍为 `help/index.html`。示例里的原生链接也需使用正确前缀。暂不承诺相对 base 或 CDN 绝对 URL。
- 路径按段匹配，`/app/` 不匹配 `/apple/`。参数传入未编码单段字符串，拒绝空值、点段、斜杠、反斜杠、查询串、片段和编码后可绕出目录的输入。统一 Unicode 规范化后逐段编码 URL，输出路径必须位于构建目录内。
- 静态文件互撞、动态枚举重复、仅大小写不同的输出、覆盖 `public/` 文件或保留的 SPA 入口时，构建失败并列出冲突 URL、输出文件和来源。例外仅为下表明确规划的首页分配。
- 插件看不到任意 SPA 内部路由表。根范围内静态页优先，构建报告列出所有占用的 URL。应用内已经使用同一路径的情况需由项目检查，不能承诺自动发现。

### 3.2 首页与回退入口

| 模式 | `/` 的输出 | SPA 回退文件 | 未命中页面 |
| --- | --- | --- | --- |
| 混合，根范围，无静态首页 | 原 SPA `index.html` | `index.html` | 静态专区内 404，其他文档请求交给 SPA |
| 混合，根范围，有静态首页 | 静态 `index.html` | `__spa.html` | 同上，严禁回退到静态首页 |
| 混合，SPA 范围 `/app/` | 静态首页，缺失时为 404 | `app/index.html` | 仅 `/app/` 内回退，其余 404 |
| 纯静态 | 静态首页，缺失时为 404 | 无 | 404 |

SPA 入口迁移只改变构建产物，保留源文件。移动后重新校验脚本、样式和预加载 URL。根范围的未知业务地址交给 SPA 后可能返回 HTTP 200。需要真实 HTTP 404 的内容目录必须加入 `staticScopes` 或采用独立 SPA 前缀。

### 3.3 一个判定函数，三处使用

开发中间件、预览中间件和生产部署规则生成器共享一份路径清单。按以下顺序判定，首个命中即结束。

1. 排除 Vite 内部请求、代理/API、站点 base 外请求和非 GET/HEAD 请求，由原处理链负责。非法路径不能参与 SPA 回退。
2. 已存在的静态资源按文件返回。不存在的脚本、样式、图片和保留资源目录下的请求返回 404，不能返回 HTML。处理 HTML 文档时先执行规范 URL 规则。
3. 对已知静态页，`/help` 和 `/help/index.html` 均 308 到 `/help/`，保留查询串。规范地址返回该页。非根 SPA 入口 `/app` 同样规范到 `/app/`，其他 SPA 深链接不强加斜杠。
4. 命中静态专区但没有对应页面时返回 404。优先使用自定义 `404.html`，保留错误状态码。
5. 仅对允许范围内的 HTML 文档请求内部重写到 SPA 入口，保留地址栏和查询串。其余请求返回 404。HEAD 和 GET 状态、响应头一致，HEAD 无正文。

开发服务器仅为匹配的候选模板执行数据加载。无关的 SPA 页面、代理和开发客户端不会触发该加载器。构建时仍会检查全部模板和水合目标。SPA 支持用户名、版本号等含点路径，常见资源扩展名和 `/assets/` 受保护。`Accept` 中更具体的 HTML 媒体范围优先，显式 `text/html;q=0` 不回退到 SPA。

**导航边界**　SPA 内部使用原来的 Router。跨 SPA 与静态页边界使用原生 `<a>`，React Router 也可用 `<Link reloadDocument>`。整页导航会丢失未持久化的内存状态。Hash Router 可以保留自己的片段导航，但服务器看不到 `#` 后的路径，不能据此分发不同静态文档。

### 3.4 可直接转成集成测试的请求矩阵

A 为根范围 SPA，静态页 `/help/`，`staticScopes: ['/help/']`。B 在 A 上增加静态首页。C 为静态首页和 `/app/` 专区。D 为纯静态站。除特别标注外均为 HTML GET。

| 用例 | 配置 | 请求 | HTTP | 必须验证 |
| --- | --- | --- | --- | --- |
| R01 | A | `/` | 200 | SPA 启动脚本存在 |
| R02 | A | `/dashboard?tab=2` | 200 | SPA 深链接可刷新，地址和查询串不变 |
| R03 | A | `/help/` | 200 | 正文和标题存在，无应用脚本和脚本预加载 |
| R04 | A | `/help?x=1` | 308 | `Location: /help/?x=1`，无重定向循环 |
| R05 | A | `/help/missing/` | 404 | 错误页，不能返回 SPA |
| R06 | A | `/assets/missing.js` | 404 | 不能返回 HTML 应用入口 |
| R07 | B | `/` | 200 | 静态首页，无 SPA 脚本 |
| R08 | B | `/login` | 200 | 使用 `__spa.html`，不能出现静态首页正文 |
| R09 | C | `/app/settings` | 200 | 使用 `app/index.html` 且资源 URL 有效 |
| R10 | C | `/apple/` | 404 | 不得被 `/app/` 捕获 |
| R11 | D | `/unknown/` | 404 | 不输出 SPA 回退 |
| R12 | A 加 `base: '/site/'` | `/site/help/` | 200 | CSS、图片链接只带一次 `/site/` 前缀 |

开发模式允许 Vite 的热更新脚本。零应用 JS 断言针对生产构建。额外覆盖 HEAD、重定向、API 代理、中文 slug 和禁用 JS。部署时对真实站点重放同一矩阵，不能只检查 `dist/` 文件是否存在。

**交付给部署者**　构建报告提供 base、静态 URL、静态专区、SPA 范围、回退文件和错误页映射。提供一份可运行的参考服务器规则和常见托管配置示例。托管平台需支持目录索引、重定向和按路径重写才能保证上述语义。插件不直接修改用户的托管配置，也不以构建成功代替线上规则验证。

### 3.5 生产路径清单 v1

以矩阵 B 为例，假设项目还提供了自定义错误页。URL 键均相对站点 base，文件值相对输出目录。生产服务器只需要按第 3.3 节的优先级查找这些文件，无需运行框架或执行页面数据模块。

```json
{
  "version": 1,
  "base": "/",
  "pages": {
    "/": "index.html",
    "/help/": "help/index.html"
  },
  "staticScopes": ["/help/"],
  "spa": { "scope": "/", "fallback": "__spa.html" },
  "notFound": "404.html"
}
```

纯静态站的 `spa` 为 `null`。未提供错误页面时，`notFound` 为 `null`，服务端仍须返回 404。此清单供部署和预览工具读取，不注入浏览器。构建时对照清单核实所有文件存在，部署配置生成器遇到无法表达的规则必须列出差异。

<a id="architecture"></a>

## 4. 技术架构

### 4.1 责任边界

```text
                      SidePages 插件
                            │
                解析配置、扫描页面、规划入口
                   ┌────────┴────────┐
              已有 SPA 图          静态页面图
              浏览器入口           服务端编译
                   │                 │
                   │           数据枚举、路由校验
                   │                 │
                   │           逐页渲染、收集依赖
                   └────────┬────────┘
                     客户端资源构建
                            │
                   按页组装 HTML 与资源
                            │
                     dist/ + 部署报告
```

| 1.0 模块（相对 `src/`） | 负责 | 明确边界 |
| --- | --- | --- |
| `core/plugin.ts` | 接入 Vite 生命周期，校验选项，调度构建 | 避免内部 SSR 构建再次触发外层插件 |
| `core/pages.ts`、`core/data.ts` | 扫描、配对数据文件、展开参数、去重 | 不加载原 SPA 入口，不把 data 模块导入客户端 |
| `core/routes.ts` | 生成规范 URL、输出路径、作用范围和请求判定 | 纯函数，可由单元测试、开发、预览和部署共用 |
| `core/render.ts`、`core/hydration.ts` | 渲染上下文、超时、文档模板、head 合并 | 不导入框架运行时，不复制 SPA 的入口脚本 |
| `core/build.ts` | 关联页面、模块和最终资源，处理依赖顺序与保留集合 | 不改图片内容和属性，不按全局开关删除 JS |
| `adapters/react.ts`、`adapters/vue.ts` | 框架渲染、上下文、样式及水合入口 | 只加载所选框架。适配器接口先保持内部使用 |
| `core/server.ts`、`deploy.ts` | 请求分流、开发刷新、预览、部署报告 | 不承担生产 SSR 或客户端路由 |

三个示例均可独立运行，参见 [React 混合站](../examples/react-hybrid/README.md)、[纯静态博客](../examples/static-blog/README.md) 和 [Vue 混合站](../examples/vue-hybrid/README.md)。

### 4.2 内部接口草案

下方伪代码记录初期设计意图。具体实现由内部模块管理，插件使用方只依赖公开入口。

```ts
interface PagePlan {
  source: string
  path: string
  output: string
  params: Record<string, string>
  hydrate: boolean
}

interface RenderContext {
  page: PagePlan
  props: Record<string, unknown>
  signal: AbortSignal
}

interface FrameworkAdapter {
  name: string
  extensions: readonly string[]
  render(ctx: RenderContext): Promise<{
    body: string
    head: string
    usedModules: string[]
  }>
  clientEntry?(page: PagePlan): string
}
```

React 适配器用 `react-dom/static` 生成完整内容，等待异步边界，收集 React 19 输出的文档元数据。水合时使用 `hydrateRoot`。Vue 适配器逐页创建应用，使用 `renderToString` 和独立 SSR 上下文，水合时以 `createSSRApp` 挂载。不能复用跨页面可变的应用实例、路由状态或 store。适配器未提供水合入口时，用户开启水合应得到明确错误。

### 4.3 构建流程与资源隔离

1. **确定入口。** 读取 Vite root、base 和输出目录。混合模式保留原 HTML 入口，静态页使用独立模板。纯静态模式生成内部入口。扫描阶段只识别页面及其数据文件。
2. **一次服务端编译。** 以页面和数据模块作为一次 SSR 构建的输入。通过 Vite 执行内部 SSR 构建，关闭产物发布，临时文件在成功和失败时都清理。SPA 入口不得在 Node 中求值。共享组件若引入浏览器专用 SDK，静态构建仍会失败，应指出对应页面和模块。
3. **先规划，后输出。** 执行数据加载，展开 URL，检查所有输出冲突。每一页保留独立上下文。1.0 串行渲染，在内存中保留结果至组装阶段。等确认没有跨页状态污染及内存回退后再开放受控并发。
4. **关联资源。** 建立页面到模块、模块到最终 CSS 和资源的映射。静态依赖通过构建图追踪，异步依赖按实际渲染记录。不可仅用“某模块首次执行”判断归属，模块缓存会让第二页漏掉共享懒加载样式。优先做两个页面共用异步组件的验证样例。
5. **一次客户端构建。** 统一处理原 SPA、按需水合入口和静态页所需的 CSS、字体及图片。纯静态页不得引入 SPA 入口。框架水合入口可按页面模板复用，动态文章不逐篇打包正文或整个站点的路由清单。
6. **按页写出。** 根据最终资源文件名组装 HTML。先计算所有 SPA、交互页面、独立脚本和资源的保留并集，再清理仅用于构建的入口。删除候选资源前确认没有其他页面、清单或下载链接引用。纯静态页不引用应用脚本、模块预加载、路由状态或水合数据。
7. **审计与报告。** 检查 HTML 路径、资源存在性、脚本策略、冲突和路由数量，输出分阶段耗时及部署规则。异常携带阶段、来源文件、URL 和原因。数据错误、超时或缺失资源应使构建返回非零，禁止把部分生成的站点标为成功。

### 4.4 开发与兼容策略

- 开发服务器在默认 SPA 回退之前识别静态 URL，按需调用同一数据和渲染接口。新增、删除、重命名页面时重建路径清单，数据文件变化使关联页失效。首版允许静态文档整页刷新，原 SPA 的 HMR 必须正常。
- 预览只读取构建产物，不能重新执行页面加载器来掩盖缺失文件。预览所需的清单只含公开路径和规则，不能包含磁盘绝对路径或 props。
- 可参考旧项目的 HTML 解析、资源 URL 重写、超时和回归测试。不得照搬单入口限制、全局 JS 清理和首页专用 Router 逻辑。移植代码时保留原许可证和归属说明。
- 未来的已有路由预渲染单独设计。只有显式列出的公开路径可执行 loader 或导航守卫。需另行验证数据序列化、重定向、登录状态、客户端首次导航和水合一致性。独立页与 Router 预渲染地址重复时构建失败。

<a id="roadmap"></a>

## 5. 开发路线与发布条件

以下版本表达依赖顺序，不代表发布日期。先让最小样例贯穿开发、构建、预览和部署，再扩展框架和渲染选项。

| 里程碑 | 交付物 | 进入下一阶段前必须证明 |
| --- | --- | --- |
| 0.1 · React 基础版 | 单包 React 入口、静态和混合模式、文件路由、资源隔离、默认零应用 JS、开发和预览分流 | R01–R12 通过。SPA 顶层读 `window` 仍可构建。静态首页不覆盖应用入口，原 SPA 能交互 |
| 0.2 · 内容站 | 同名数据文件、动态参数、元数据、错误报告、部署示例 | 两篇文章生成不同正文和标题。冲突、缺参数、非法路径和数据异常可定位。完成 1,000 页构建 |
| 0.3 · Vue | Vue 独立入口、SFC 样式、Vue Router SPA 共存样例 | React/Vue 分别在未安装另一框架的环境中通过同一套路由、构建、浏览器测试 |
| 0.4 · 页面水合 | 布尔值和路径白名单、公开 props 序列化、按模板拆分交互入口 | 计算器点击正常，控制台无水合错误。切换相邻文章页不加载计算器和 SPA 的 JS |
| 0.5 · 性能与部署 | 基准生成器、结果归档、真实静态托管验证、兼容矩阵 | 重复测试并公开条件、原始数据及已知限制。至少一种目标托管环境通过请求矩阵 |
| 1.0 · 稳定版 | API 冻结、迁移说明、安装包和三个完整示例 | 全部硬性门槛通过，性能预算偏差有记录和处理结论，新仓库按文档能独立复现 |

### 验收顺序

0.1 执行 G01–G05、G06 的编译计数和 G07 的依赖检查。0.2 加入千页构建与数据泄漏测试。0.3 对两个适配器分别执行 G01–G07。0.4 起增加 G08。0.5 在本地测试之外增加真实部署回放。任何待开发能力都不能在发布记录中标为已通过。

### 基础能力核对

- [x] **T01 路径判定。** 把第 3 节的四组站点配置与 12 条请求写成表驱动测试。输入为路径清单和请求，输出为文件、重定向、SPA 回退、404 或交还原处理链。
- [x] **T02 最小混合构建。** 创建有浏览器专用初始化的 React SPA，加一页静态帮助。构建时记录入口执行次数，确认 SPA 入口在 Node 中执行 0 次。
- [x] **T03 首页与预览。** 添加静态首页，生成第二个 SPA 文档。开发和预览复用 T01，验证刷新、原生跳转和浏览器返回。
- [x] **T04 资源回归。** 两个静态页复用懒加载组件，各自引用专有 CSS，另加一个 SPA 独有的异步 chunk。交换渲染顺序，检查样式、动态导航和文件保留。
- [x] **T05 纯静态与发布检查。** 去掉 SPA 输入跑纯静态样例。对真实 npm 压缩包做干净安装、类型解析、构建、预览及无 JS 浏览测试，保存首份体积和耗时基线。

<a id="acceptance"></a>

## 6. 性能与验收标准

### 6.1 硬性门槛

所有门槛按对应功能启用阶段生效。使用生产构建、全新浏览器上下文和关闭缓存的直接导航。每项必须保留可复核的构建产物、网络日志或断言结果。

| 编号 | 对象 | 通过条件 | 检查方法 |
| --- | --- | --- | --- |
| G01 | 默认静态页 | 应用 JS 传输 0 B，应用脚本请求 0 次，无应用内联执行代码、模块预加载或水合数据 | 解析 HTML 和网络请求，拦截并检查脚本与模块资源。无额外脚本样例要求所有脚本请求均为 0 |
| G02 | 纯静态站 | 无用户自带脚本的样例中，构建目录内可执行 JS 文件为 0 | 递归扫描产物。混合站允许保留 SPA 文件，只检查静态页是否引用或请求它们 |
| G03 | 原 SPA | 深链接可刷新、登录样例和交互回归通过，新增静态页的专有模块不进入 SPA 首屏 | 原 SPA 与混合版对照，在浏览器实际点击、切换路由并核对网络 |
| G04 | 页面隔离 | 其他页面专有 JS 下载 0 B，所有引用资源可访问，两页共享懒加载 CSS 均生效 | 检查构建图、计算样式和请求，验证根目录和子目录部署 |
| G05 | SSG 正确性 | 已枚举 URL 与 HTML 一一对应，静态正文、标题和链接禁用 JS 后可用。R01–R12 全通过 | 对照路径清单、响应正文、状态码和 Location。检查 404 不返回 SPA |
| G06 | 构建规模 | 标准样例每次最多一次站点 SSR 编译、一次客户端编译。构建次数不随页面数增加 | 对编译入口计数，区分独立的 worker 或第三方子构建。1,000 页样例 0 缺页、0 错页 |
| G07 | 数据与依赖 | 客户端无构建专用模块、测试密钥和未选框架。无强制 Router、图片编码器或插件自带原生二进制 | 以测试哨兵字符串检查 HTML、JS、映射文件和清单。对 npm 包执行隔离安装测试 |
| G08 | 页面水合 | 交互页仅恢复一次，0 水合警告、0 未处理异常。相邻静态页继续满足 G01 | 浏览器点击计数器，捕获控制台和网络，比较两类页面 |

用户显式引入的独立脚本单独列账，不能把这类页面宣传为“整页零 JS”。部署目录大小、npm 安装体积和访问页面时实际传输量分别统计。

### 6.2 初始性能预算

以下数字是性能预算。实测数据见 [1.0 基准](benchmark-1.0-final.zh-CN.md)和[历史对照](comparison-1.0-final.zh-CN.md)。构建耗时和内存以同条件重复结果为准。

| 项目 | 建议目标 | 比较口径 |
| --- | --- | --- |
| npm 压缩包 | ≤ 50 KiB | 读取 `npm pack --json` 的压缩大小。另报解压大小及生产依赖数 |
| 核心直接生产依赖 | ≤ 3 个 | 包清单的 `dependencies`，另列可选依赖、peer 和传递依赖 |
| SPA 首屏 JS 增量 | ≤ 1 KiB gzip | 同源码、同一锁文件，启用混合模式与原始 Vite 版本首屏实际加载的 JS 总量差 |
| 水合入口新增 JS | ≤ 1 KiB gzip | 与同框架、同组件、同 props 的手写水合入口对照，压缩参数一致，另报内联数据体积 |
| 静态页 FCP、LCP | 各自回退不超过 10% | 与相同正文、CSS、字体和图片的手写静态 HTML 对照，不使用不同图片或不同交互模式换取分数 |
| 构建耗时、峰值内存 | 同规模稳定基线回退超过 15% 时复测 | 同机器、相同依赖和数据规模。两轮均超出则记录原因，修复或明确接受差异 |

### 6.3 基准数据与复现协议

1. **建立对照。** 同一份 SPA 分别构建原始版和混合版。准备相同内容的手写 HTML、纯静态版、按页水合版。基准数据本地生成，禁用外部 API 和统计脚本。
2. **区分规模。** 分别生成 10、100、1,000、10,000 页。每页固定约 4 KiB 正文、一个唯一标题、共享布局和局部样式。分开测“一份模板展开 N 个 URL”和“N 个独立组件”。10,000 页用于压力观察，初期不做每次提交的阻断项。
3. **记录构建。** 固定硬件、系统、Node、Vite、框架版本与锁文件。冷缓存、热缓存各跑 5 次，报告中位数和范围。记录扫描、编译、数据、渲染、写盘耗时、进程树峰值内存、产物大小及 HTML 数量。保留失败和超时样本。
4. **记录浏览器。** 固定浏览器版本，使用下行 4 Mbps、上行 1 Mbps、延迟 80 ms、CPU 降速 4 倍的本地测试。每组 5 次冷启动，记录 FCP、LCP、CLS、请求数和脚本传输量。gzip 比较采用同一压缩级别，不能与网络传输量混用。
5. **归档。** 每次保存版本号、提交标识、机器信息、命令、原始样本和对照结果。PR 跑小规模和功能检查，发布候选跑完整基准及真实部署回放。性能对外表述必须注明测试环境、页面和样本数。

### 6.4 最终发布检查

- [x] 新用户根据 README 能完成“已有 SPA 增加帮助页”和“创建纯静态博客”，无需访问旧仓库。
- [x] `package.json` 的 `name` 为 `sidepages`。从 npm 压缩包安装后，分别验证 `sidepages/react` 和 `sidepages/vue` 的导入及类型解析。压缩包包含许可证和文档，未包含样例私有数据或服务端临时产物。
- [x] 文档列明受支持的版本、base 限制、静态路径优先级、跨模式导航与各托管平台配置前提。
- [x] 发布说明区分实际测量和目标值，未把原型、未发布适配器或已有 Router 的自动预渲染当作正式能力。
