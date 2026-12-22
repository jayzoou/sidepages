# SidePages

[English](https://github.com/jayzoou/sidepages/blob/main/README.md) · 简体中文 · [官网](https://jayzoou.github.io/sidepages/zh/) · [文档](https://jayzoou.github.io/sidepages/zh/docs/) · [在线体验](https://jayzoou.github.io/sidepages/zh/playground/)

**为已有的 Vite SPA 添加静态页面。**

保留 React 或 Vue 的入口和路由。一次 Vite 构建，应用和独立 HTML 一起输出到 `dist/`，生产环境无需 SSR 服务。

| 访问路径 | 浏览器加载的内容 |
| --- | --- |
| `/dashboard` | 现有 SPA |
| `/help/` | 静态 HTML，**默认 0 B 应用 JS** |
| `/calculator/` | 先显示静态报价，再单独为此页加载交互脚本 |

## 快速开始

已有 ESM 项目需使用 Node.js ≥22.12、Vite `^8.4.4`、React 与 React DOM 19 或 Vue `^3.5.0`，以及对应的官方 Vite 插件。

```sh
npm install -D sidepages
```

选择一个框架，在原有框架插件后加入 `pages()`，保留其他配置，再创建对应的帮助页。

### React

<!-- sidepages:react -->

```ts
// vite.config.ts
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default {
  plugins: [react(), pages()],
}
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
import vue from '@vitejs/plugin-vue'
import pages from 'sidepages/vue'

export default {
  plugins: [vue(), pages()],
}
```

```vue
<!-- src/static-pages/help.vue -->
<template>
  <h1>帮助中心</h1>
</template>
```

<!-- /sidepages -->

### 访问页面

```sh
npx vite
```

访问 `/help/`。照常运行 `npm run build`，即可生成 `dist/help/index.html`。从 SPA 用 `<a href="/help/">` 跳转。SidePages 不会自动预渲染已有路由。

## 常用配置

替换原来的 `pages()` 即可。

| 用途 | 配置 |
| --- | --- |
| 缺失的帮助文章返回 404 | `pages({ staticScopes: ['/help/'] })` |
| 为已有的计算器页面开启交互 | `pages({ hydrate: ['/calculator/'] })` |
| 构建纯静态站点 | `pages({ mode: 'static' })` |

**MDX**（SidePages 1.1+）安装开发依赖 `@mdx-js/rollup@^3.1.0`，使用 `pages({ mdx: true })`，新增 `src/static-pages/faq.mdx` 即可访问 `/faq/`。已有编译器时用 `mdx: 'external'`。

部署时优先提供静态文件，再按 `dist/sidepages.json` 配置 SPA 回退。 [部署指南](https://jayzoou.github.io/sidepages/zh/docs/deployment/)

可选用[独立检查器](https://github.com/jayzoou/sidepages/blob/v1.2.0/docs/check-routes.zh-CN.md)检查旧路由和返回 200 的错误页面。

[使用指南](https://jayzoou.github.io/sidepages/zh/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/zh/docs/api/) · [示例](https://jayzoou.github.io/sidepages/zh/examples/) · [博客教程](https://jayzoou.github.io/sidepages/zh/docs/blog/) · [迁移](https://jayzoou.github.io/sidepages/zh/docs/migration/) · [性能实测](https://jayzoou.github.io/sidepages/zh/benchmarks/) · [MIT](../../LICENSE)
