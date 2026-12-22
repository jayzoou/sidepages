# SidePages

English · [简体中文](https://github.com/jayzoou/sidepages/blob/main/docs/zh-CN/quick-start.md) · [Website](https://jayzoou.github.io/sidepages/) · [Docs](https://jayzoou.github.io/sidepages/docs/) · [Playground](https://jayzoou.github.io/sidepages/playground/)

**Add static pages to your existing Vite SPA.**

Keep your React or Vue entry point and router. One Vite build puts your app and standalone HTML in `dist/`. No production SSR server required.

| URL | What loads |
| --- | --- |
| `/dashboard` | Your existing SPA |
| `/help/` | Static HTML, **0 B of application JS by default** |
| `/calculator/` | Static HTML with opt-in page hydration for the calculator |

## Quick start

Use an ESM app with Node.js ≥22.12, Vite `^8.4.4`, React + React DOM 19 or Vue `^3.5.0`, and the official framework plugin.

```sh
npm install -D sidepages
```

Choose one framework. Add `pages()` after its plugin, keep your other settings and create the Help file below.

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
  return <h1>Help Center</h1>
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
  <h1>Help Center</h1>
</template>
```

<!-- /sidepages -->

### Open the page

```sh
npx vite
```

Visit `/help/`. Run `npm run build` to generate `dist/help/index.html`. Use `<a href="/help/">` to open it from the SPA. SidePages does not prerender existing router views.

[Check existing routes and detect wrong HTTP 200 pages](https://github.com/jayzoou/sidepages/blob/v1.2.0/docs/check-routes.md) with the optional standalone CLI.

## Common options

Replace `pages()` in the same plugin list.

| Goal | Configuration |
| --- | --- |
| Return 404 for missing help articles | `pages({ staticScopes: ['/help/'] })` |
| Hydrate an existing calculator page | `pages({ hydrate: ['/calculator/'] })` |
| Build without an SPA | `pages({ mode: 'static' })` |

**MDX** (SidePages 1.1+) · Install `@mdx-js/rollup@^3.1.0` as a dev dependency, use `pages({ mdx: true })` and add `src/static-pages/faq.mdx` for `/faq/`. With an existing compiler, use `mdx: 'external'`.

Serve static files first and configure SPA fallback from `dist/sidepages.json`. [Hosting guide](https://jayzoou.github.io/sidepages/docs/deployment/)

[Guide](https://jayzoou.github.io/sidepages/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/docs/api/) · [Examples](https://jayzoou.github.io/sidepages/examples/) · [Blog tutorial](https://jayzoou.github.io/sidepages/docs/blog/) · [Migration](https://jayzoou.github.io/sidepages/docs/migration/) · [Benchmarks](https://jayzoou.github.io/sidepages/benchmarks/) · [MIT](LICENSE)
