# 使用指南

[English](../en/guide.md) · [中文首页](quick-start.md)

## 安装

在已有 Vite 应用的根目录执行以下命令，再按[快速开始](quick-start.md)添加 React 或 Vue 插件。

```sh
npm install -D sidepages
```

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

| 写法 | 行为 |
| --- | --- |
| `pages()` | 默认混合模式，扫描 `src/static-pages`。保留原 SPA 的 `index.html` |
| `pages({ mode: 'static', dir: 'src/pages' })` | 仅静态页面，目录相对 Vite root，无须 SPA 入口 |
| `pages({ staticScopes: ['/docs/'] })` | 未知的 `/docs/*` 路径返回 404，避免误入 SPA |
| `pages({ spa: { scope: '/app/' } })` | 仅 `/app/` 及子路径进入 SPA，请同步设置应用 Router 前缀 |
| `pages({ hydrate: ['/calculator/'] })` | 仅为指定页面恢复交互，可与混合模式或纯静态模式组合 |

React 扫描默认导出组件的 `.tsx` 和 `.jsx` 文件，Vue 按相同规则扫描 `.vue` 文件。`index.tsx` 对应目录首页，`about.tsx` 对应 `/about/`，根目录 `404.tsx` 生成 `404.html`。同一路径只能有一个来源。以下划线或点开头的文件和目录、测试文件以及数据文件不生成页面。建议把共享组件放在扫描目录外。

1.x 支持默认 Vite 应用构建和绝对路径 base（例如 `/`、`/site/`）。暂不支持自定义多入口、库模式、监听构建、可选参数或通配路径、已有 Router 路由预渲染。没有图片编码器。静态页使用独立 HTML 文档，不继承 SPA 模板中的脚本。静态页需要少量交互时可以单独启用水合。

## 按页水合

在已有 Vite 配置中，将 `pages()` 替换为以下配置。React 和 Vue 使用相同选项，仍分别从 `sidepages/react` 或 `sidepages/vue` 导入。

```ts
pages({
  staticScopes: ['/help/'],
  hydrate: ['/calculator/'],
})
```

- 默认值 `false` 和空数组都不生成水合入口。设为 `true` 会水合所有正常生成的页面。SPA、独立的 404 错误文档不参与选择。
- 数组中的每个值必须与 `sidepages.json` 中的具体页面路径一致，包含末尾斜杠。根路径使用 `/`。不包含部署前缀、查询串或片段。未知目标会使构建失败。
- 动态页先展开再匹配。对 `blog/[slug].vue` 或 `blog/[slug].tsx` 使用 `hydrate: ['/blog/first/']`，不支持模板表达式或通配符。选中的同模板 URL 共用客户端入口，每页只嵌入自己的数据。
- 无 SPA 时可用 `pages({ mode: 'static', hydrate: ['/calculator/'] })`。这时站点会包含计算器 JS，其他页面仍默认零脚本。

新增数据文件和以下两种组件之一。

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

构建时先输出 HTML。浏览器使用 React 的 `hydrateRoot` 或 Vue 的 `createSSRApp` 复用 DOM。启用水合的页面会多一层 `#sidepages-root`，使用 `body > main` 等选择器时请留意。请让两端首次渲染的内容一致，把浏览器专属逻辑放在 `useEffect` 或 `onMounted` 中。运行时代码不能直接导入 `.data.ts` 或 Node 专用模块。整个页面一起恢复交互，SPA 的 Router、状态和插件不会自动挂载到页面。

**水合页的全部 props 都公开可见**，即使某个字段没有显示在正文中。只返回可公开、可无损 JSON 往返的普通对象、数组、字符串、布尔值、有限数字和 null。日期先转成字符串。循环引用、undefined、函数、BigInt、非有限数字、负零、稀疏数组和自定义实例等会触发报错。插件对内联 JSON 的脚本边界转义。密钥、会话和私有数据必须留在加载函数内部。

Vue 混合构建为水合代码和 SPA 分别裁剪运行时，避免 SPA 首屏下载水合实现。两类页面之间整页跳转时可能分别下载各自的 Vue 代码。部署时请保留完整的 `dist/assets/`。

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
mkdir local-pack
npm pack --pack-destination local-pack
```

将 `<version>` 换成实际打包版本。在应用根目录执行 `npm install -D "/path/to/sidepages/local-pack/sidepages-<version>.tgz"`，再按[快速开始](quick-start.md)接入。应用只需自己的框架和对应的官方 Vite 插件。

### 1.1.0 的 MDX 示例

在仓库根目录运行 `npm run dev:mdx` 或 `npm run dev:vue-mdx`。已有项目可参考 [MDX 选项](api.md)选择编译器。
