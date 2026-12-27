# 使用指南

[English](../en/guide.md) · [中文首页](quick-start.md)

## 安装

在已有 Vite 应用的根目录执行以下命令，再按[快速开始](quick-start.md)添加 React 或 Vue 插件。

```sh
npm install -D sidepages
```

Windows 下若出现 `Windows 8.3 short path` 提示，请在项目目录执行 `node -p "require('node:fs').realpathSync.native(process.cwd())"`，从输出的完整路径重启终端，并检查 Vite 根目录和配置文件路径。重新构建后，在预览中检查原 SPA 的深链接、刷新和交互。仅构建成功仍可能白屏。

## 运行仓库示例

本节命令在 SidePages 源码根目录执行。从零新建项目可直接看[创建博客](#blog)。

本地验证使用 Node 22.22.2、npm 10.9.7、Vite 8.4.4、React 19.3.1 和 Vue 3.5.48。建议使用 Node 22.22+ 运行包含 React Router 的样例。

```sh
npm ci
npm run build
npm run dev        # React Router
# 或者运行 Vue Router 示例
npm run dev:vue
```

访问终端显示的本地地址。打开 `/dashboard` 点击计数按钮，进入设置页验证 SPA 懒加载，再通过“帮助文档”进入 `/help/`。在两套混合示例中，点击“费用计算器”打开 `/calculator/`，点击“增加一人”将每月费用从 ¥60 改为 ¥80。回到 `/help/` 可验证相邻页面仍是静态 HTML。开发模式包含 Vite 热更新客户端，检查零应用 JS 请使用生产预览。

```sh
npm run build:examples
npm run preview      # React
npm run preview:vue  # Vue
# 单独预览纯静态博客
npx vite preview examples/static-blog
```

- React 混合站 `examples/react-hybrid/` 使用 React Router，入口直接读取 `window.localStorage`，静态构建不会求值该入口。
- Vue 混合站 `examples/vue-hybrid/` 使用 Vue Router 4.6.5。进入 `/help/` 后可继续打开 `/help/navigation/` 和 `/help/storage/`，验证动态 SSG。未知的 `/help/missing/` 返回自定义 404。
- 纯静态博客 `examples/static-blog/` 从同一份 JSON 生成首页和三篇文章。开发时运行 `npm run dev:blog`，修改 `examples/static-blog/src/posts.json` 即可查看变化。原来的 `/first/` 示例已迁至 `/blog/first-post/`。

## 配置

`pages()` 保留原 SPA，扫描 `src/static-pages/` 下默认导出的 React 组件（`.tsx`、`.jsx`）或 Vue 组件（`.vue`）。`pages({ dir: 'pages' })` 改为扫描 Vite 根目录下的 `pages/`。

| 文件 | 访问路径 |
| --- | --- |
| `help.tsx` | `/help/` |
| `help/index.tsx` | 同样是 `/help/`，两者选一个 |
| `blog/[slug].tsx` | 由同名 `.data.ts` 列出，例如 `/blog/first/` |
| `404.tsx` | 错误文档 `/404.html` |

以点或下划线开头的文件和目录、测试文件、数据文件会跳过。共享组件放在扫描目录外。使用默认 Vite 应用构建和绝对路径 base，如 `/` 或 `/site/`。暂不支持自定义多入口、库模式、监听构建和自动预渲染已有 Router 路由。

### 纯静态模式

```ts
pages({ mode: 'static' })
```

至少生成一个页面。无需 SPA 入口或 Router，省略 `spa` 和 `staticScopes`。可以单独为交互页启用水合。

### 添加 MDX

```sh
npm install -D @mdx-js/rollup@^3.1.0
```

```ts
pages({ mdx: true })
```

新增 `src/static-pages/faq.mdx`，写入 `# 常见问题`，访问 `/faq/`。原有组件继续生效。已有 MDX 编译器时用 `mdx: 'external'`，详见 [API 参考](api.md)。

<a id="hydration"></a>

## 按页水合

为现有项目添加计算器。构建时 HTML 已显示每月 ¥60，点击按钮后变为 ¥80。帮助页仍无需应用 JS。

先创建数据文件，再选择一个框架创建组件。

```ts
// src/static-pages/calculator.data.ts
export function load() {
  return { props: { price: 20 }, head: { title: '费用计算器' } }
}
```

```tsx
// src/static-pages/calculator.tsx
import { useState } from 'react'

export default function Calculator({ price }: { price: number }) {
  const [count, setCount] = useState(3)
  return <button onClick={() => setCount(count + 1)}>每月 ¥{count * price}</button>
}
```

```vue
<!-- src/static-pages/calculator.vue -->
<script setup lang="ts">
import { ref } from 'vue'
defineProps<{ price: number }>()
const count = ref(3)
</script>
<template>
  <button @click="count++">每月 ¥{{ count * price }}</button>
</template>
```

### 开启交互

将 Vite 配置中的 `pages()` 替换为以下调用，再打开 `/calculator/` 点击按钮。

```ts
pages({ hydrate: ['/calculator/'] })
```

- 从 `dist/sidepages.json` 选择已生成的 URL，包含尾斜杠，省略 base、查询和片段。路径不存在会导致构建失败。动态页写 `/blog/first/`，同模板的选中页面共享客户端入口。
- React 用 `hydrateRoot`，Vue 用 `createSSRApp`，在 `#sidepages-root` 内恢复整页交互。初次渲染内容需一致。原 SPA 的路由、插件和状态不会自动挂载。浏览器专用逻辑放在 `useEffect` 或 `onMounted` 中。
- **所有水合 props 均公开**，包括未显示的字段。只传能无损往返的普通 JSON 数据，日期先转字符串。密钥留在加载函数中。客户端不能导入 `.data.ts` 或 Node 专用模块。
- Vue 可能为 SPA 与水合页分别生成运行时代码。部署时保留完整的 `dist/assets/`。
- 混合站启用水合时，保留 Vite 默认的 CSS 拆分。设为 `build.cssCodeSplit: false` 会合并样式，静态页的全局规则可能隐藏 SPA 登录按钮。SidePages 只提示风险。若需单一 CSS 文件，请用 CSS Modules、Vue scoped 或页面专属选择器限定样式，并在构建后实测登录和懒加载页面。
- 避免用 `/assets/` 存放页面。部分宿主只在这里查找资源文件，即使本地预览通过，线上仍可能返回 404。

## 构建时数据和动态页面

在静态页面目录里，让页面组件和数据模块使用相同的基本文件名。动态参数必须独占一段路径。`blog/[slug].tsx` 和 `[lang]/blog/[slug]/index.tsx` 都可以使用。带参数的页面必须有同名的 `.data.ts`。固定页面不需要数据时可省略该文件。

```text
src/
  posts.ts
  static-pages/
    index.tsx
    index.data.ts
    blog/
      [slug].tsx
      [slug].data.ts
```

<a id="blog"></a>

### 从空目录创建纯静态博客

使用 Node 22.22+ 和下列已测版本。在空目录中执行以下命令。无需创建 `index.html`、SPA 入口或 Router。

```sh
npm init -y
npm pkg set type=module
npm install react@19.3.1 react-dom@19.3.1
npm install -D vite@8.4.4 @vitejs/plugin-react@6.3.1 sidepages
```

按文件注释创建以下六个文件。

<!-- sidepages:blog -->

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({ plugins: [react(), pages({ mode: 'static' })] })
```

```ts
// src/posts.ts
const posts = [
  { slug: 'first', title: '第一篇', description: '开篇', paragraphs: ['欢迎阅读。'] },
  { slug: 'second', title: '第二篇', description: '续篇', paragraphs: ['静态 HTML 可以直接阅读。'] },
]
export type Post = (typeof posts)[number]
export default posts
```

```ts
// src/static-pages/index.data.ts
import posts from '../posts'

export function load() {
  return {
    props: { posts: posts.map(({ slug, title }) => ({ slug, title })) },
    head: { title: '开发笔记' },
  }
}
```

```tsx
// src/static-pages/index.tsx
export default function Home({ posts }: { posts: { slug: string; title: string }[] }) {
  return <ul>{posts.map(({ slug, title }) => (
    <li key={slug}><a href={'./blog/' + encodeURIComponent(slug) + '/'}>{title}</a></li>
  ))}</ul>
}
```

```ts
// src/static-pages/blog/[slug].data.ts
import type { StaticPath } from 'sidepages/react'
import posts, { type Post } from '../../posts'

export async function getStaticPaths(): Promise<StaticPath<{ post: Post }>[]> {
  return posts.map(post => ({
    params: { slug: post.slug },
    props: { post },
    head: { title: post.title, description: post.description },
  }))
}
```

```tsx
// src/static-pages/blog/[slug].tsx
import type { Post } from '../../posts'

export default function Article({ post }: { post: Post }) {
  return <article>
    <h1>{post.title}</h1>
    {post.paragraphs.map((text, i) => <p key={i}>{text}</p>)}
    <a href="../../">返回首页</a>
  </article>
}
```

<!-- /sidepages -->

执行 `npx vite build`，然后运行 `npx vite preview`。首页应能打开 `/blog/first/` 和 `/blog/second/`，关闭 JavaScript 后仍能阅读并返回首页。`/blog/missing/` 应返回 404。混合站可以沿用原配置并增加 `staticScopes: ['/blog/']`。

### 数据约束

- 固定页使用 `load()` 返回 `{ props, head? }` 或 `{ head }`。动态模板使用 `getStaticPaths()` 返回 `{ params, props, head? }[]`。两者支持同步或异步，每个数据入口每次构建执行一次，单次加载超时为 30 秒。路径先全部校验，再逐页渲染。
- `params` 与模板参数一一对应。提供未编码的非空单段字符串，不能包含分隔符、查询串、百分号或点段。重复 URL、大小写冲突、非法路径及与 `public/` 的冲突会使构建失败。组件只收到显式的 `props`，需要 slug 时也要通过 props 传递。
- `head` 可以逐项覆盖组件中的 `title`、`description`、`canonical`，未提供的项保留组件值。canonical 支持明确的 HTTP(S) 网址或站点根相对路径，子目录部署时自行加前缀。插件不猜测域名。
- 数据模块只在服务端求值。客户端禁止导入页面目录中的 `.data.ts`。未水合页面不会自动序列化 props。水合页会在 HTML 内嵌公开 props，路径清单不包含 props。正文、元数据、路径、资源和 `public/` 目录对所有访问者公开。不要将私人数据放入这些位置。
- 开发时仅加载可能匹配请求的模板。数据模块及其本地导入变更会使缓存失效。加载失败后可重试，不相关的 SPA 路径仍可访问。覆盖同一路径形状的动态模板仍需执行才能确定是否有静态页。外部 API 和用文件系统直接读取的内容不在模块依赖图中，更新后可触碰对应数据文件或重启开发服务。生产预览只读取静态产物。



## 常见问题

- 跨页面请用普通 `<a>`。SPA 的 Router Link 通常会拦截站内跳转。子目录部署时请使用 `import.meta.env.BASE_URL` 拼接路径。
- 如果刷新后看到 SPA，先检查构建清单是否包含该 URL，再按[部署指南](deployment.md)核对回退顺序。
- 静态组件及其依赖在 Node 中执行。遇到 `window is not defined` 时，将浏览器逻辑移到水合后的生命周期，避免在模块顶层导入依赖浏览器的库。

仓库回归使用 `npm run release:check`，需要本机 Apache 2.4 和匹配的 Chromium。混合站 Nginx 另跑 `npm run test:nginx`。

<a id="local"></a>

## 本地打包

在 SidePages 源码根目录执行。使用新的输出目录，保留已有压缩包。

```sh
npm ci
node scripts/pack.mjs
```

打包时只精简临时目录内的历史说明，保留全文链接。将 `<version>` 换成实际打包版本。在应用根目录执行 `npm install -D "/path/to/sidepages/local-pack/sidepages-<version>.tgz"`，再按[快速开始](quick-start.md)接入。应用只需自己的框架和对应的官方 Vite 插件。

<a id="build-options"></a>

## 高级构建配置

- **MDX 缓存**。内置编译器默认缓存构建时的 JS 和源码映射。命中后仍解析依赖并运行后续插件。开发和外部编译器不使用此缓存。缓存位于 `cacheDir/sidepages`，仅在可信工作区复用，勿部署。快照上限 32 MiB，单条超过 1 MiB 时跳过。手动修改依赖但版本和锁文件不变时，清理缓存。
- **页面缓存**。确定性页面可用 `pages({ renderCache: 'content-v1' })`。命中只跳过页面渲染，仍会加载数据、编译、处理元数据和资源并写入 HTML 与清单。环境、外部依赖、文件或接口数据变化时更新键。依赖时间、随机数或渲染副作用时保持关闭。
- **分批渲染**。默认从 2,500 个未命中页面起使用独立线程。`renderBatchSize: 1000` 固定每批 1,000 页串行处理。props 包含函数或访问器时回到主线程，相应页面跳过缓存。分批无法限制编译和输出的内存。
- **Vue 编译隔离**。达到 2,500 个模板、有 Vite 文件配置、无内联插件和 MDX 且配置可复制时，SSR 编译可在子进程执行。无水合的 Vue 纯静态目录站启用渲染缓存且已有清单时，可能提前到 `buildEnd` 扫描。请在此前生成源码。依赖进程状态或不能创建子进程时，设 `renderBatchSize: false` 关闭隔离和渲染线程。
