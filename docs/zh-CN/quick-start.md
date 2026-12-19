# SidePages

[English](https://github.com/jayzoou/sidepages/blob/main/README.md) · 简体中文 · [官网](https://jayzoou.github.io/sidepages/zh/) · [文档](https://jayzoou.github.io/sidepages/zh/docs/) · [在线体验](https://jayzoou.github.io/sidepages/zh/playground/)

**为已有的 Vite SPA 添加静态页面。**

保留 React 或 Vue 应用的入口、路由和构建命令。SidePages 生成独立 HTML，**默认零应用 JavaScript**，需要交互的页面可以单独启用水合。

| 访问路径 | 浏览器加载的内容 |
| --- | --- |
| `/dashboard` | 现有 SPA 和路由 |
| `/help/` | 静态 HTML，禁用 JavaScript 也能阅读 |
| `/calculator/` | 静态 HTML，按需恢复页面交互 |

一次 Vite 构建，一份 `dist/`，无需生产 SSR 服务。

## 快速开始

在已有 ESM 项目中使用 Node.js ≥22.12、Vite `^8.4.4` 和对应的官方 Vite 插件。选择 React 与 React DOM 19 或 Vue `^3.5.0`。

```sh
npm install -D sidepages
```

选择一种框架，在原有框架插件后加上 `pages()`，保留其他 Vite 配置。

### React

<!-- sidepages:react -->

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default defineConfig({
  plugins: [react(), pages()],
})
```

```tsx
// src/static-pages/help.tsx
export default function Help() {
  return <h1>帮助中心</h1>
}
```

<!-- /sidepages -->

### Vue

<!-- sidepages:vue -->

```ts
// vite.config.ts
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import pages from 'sidepages/vue'

export default defineConfig({
  plugins: [vue(), pages()],
})
```

```vue
<!-- src/static-pages/help.vue -->
<template>
  <h1>帮助中心</h1>
</template>
```

<!-- /sidepages -->

### 查看效果

先执行 `npm run dev`，打开 `/help/`，修改标题并刷新。停止开发服务后依次运行 `npm run build` 和 `npm run preview`。如果项目没有这些脚本，使用对应命令。

```sh
npx vite
npx vite build
npx vite preview
```

访问 `/help/`，查看 `dist/help/index.html`。从 SPA 使用 `<a href="/help/">` 整页跳转。已有 Router 路由继续在客户端渲染，独立页面由 SidePages 生成。

预览时禁用 JavaScript 并刷新帮助页，确认正文仍可读、`dist/sidepages.json` 的 `pages` 包含 `/help/`。重新启用脚本后刷新已有 SPA 深链接。仅返回 HTTP 200 可能是 SPA 回退。

官网也用 SidePages 构建。无水合帮助页的浏览器测试记录了 0 次应用脚本请求、0 B 应用 JS。SidePages 1.1.0 压缩后约 48 KiB，直接生产依赖 1 个。

### MDX（需 SidePages 1.1）

安装开发依赖 `@mdx-js/rollup@^3.1.0`，使用 `pages({ dir: 'pages', mdx: true })`，创建 `pages/help.mdx` 即可生成 `/help/`。已配置 MDX 插件时使用 `mdx: 'external'`。普通项目无需安装编译器。

## 常用配置

| 用途 | 配置 |
| --- | --- |
| 未知帮助页返回 404 | `pages({ staticScopes: ['/help/'] })` |
| 让已创建的计算器页面恢复交互 | `pages({ hydrate: ['/calculator/'] })` |
| 构建纯静态站点 | `pages({ mode: 'static' })` |

**部署** 优先提供生成的静态文件，再根据 `dist/sidepages.json` 配置 SPA 回退。[部署指南](https://jayzoou.github.io/sidepages/zh/docs/deployment/)

**[React Router 与 Vue Router 示例](https://jayzoou.github.io/sidepages/zh/examples/)** · [从零创建博客](https://jayzoou.github.io/sidepages/zh/docs/blog/)

[使用指南](https://jayzoou.github.io/sidepages/zh/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/zh/docs/api/) · [迁移](https://jayzoou.github.io/sidepages/zh/docs/migration/) · [性能实测](https://jayzoou.github.io/sidepages/zh/benchmarks/) · [MIT](../../LICENSE)
