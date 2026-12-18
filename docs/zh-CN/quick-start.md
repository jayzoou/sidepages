# SidePages

[English](../../README.md) · 简体中文 · [官网](https://jayzoou.github.io/sidepages/zh/) · [文档](https://jayzoou.github.io/sidepages/zh/docs/) · [在线体验](https://jayzoou.github.io/sidepages/zh/playground/)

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

```sh
npx vite build
npx vite preview
```

访问 `/help/`，查看 `dist/help/index.html`。从 SPA 使用 `<a href="/help/">` 整页跳转。已有 Router 路由继续在客户端渲染，独立页面由 SidePages 生成。

## 常用配置

| 用途 | 配置 |
| --- | --- |
| 未知帮助页返回 404 | `pages({ staticScopes: ['/help/'] })` |
| 让已创建的计算器页面恢复交互 | `pages({ hydrate: ['/calculator/'] })` |
| 构建纯静态站点 | `pages({ mode: 'static' })` |

**部署** 优先提供生成的静态文件，再根据 `dist/sidepages.json` 配置 SPA 回退。[部署指南](https://jayzoou.github.io/sidepages/zh/docs/deployment/)

**[示例](https://jayzoou.github.io/sidepages/zh/examples/)** [React Router](https://github.com/jayzoou/sidepages/tree/HEAD/examples/react-hybrid) · [Vue Router](https://github.com/jayzoou/sidepages/tree/HEAD/examples/vue-hybrid) · [从零创建博客](https://jayzoou.github.io/sidepages/zh/docs/blog/)

[使用指南](https://jayzoou.github.io/sidepages/zh/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/zh/docs/api/) · [迁移](https://jayzoou.github.io/sidepages/zh/docs/migration/) · [性能实测](https://jayzoou.github.io/sidepages/zh/benchmarks/) · [MIT](../../LICENSE)
