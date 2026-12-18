# SidePages

English · [简体中文](./docs/zh-CN/quick-start.md) · [Website](https://jayzoou.github.io/sidepages/) · [Docs](https://jayzoou.github.io/sidepages/docs/) · [Playground](https://jayzoou.github.io/sidepages/playground/)

**Add static pages to your existing Vite SPA.**

Keep your React or Vue entry point, router and build command. SidePages generates standalone HTML with **zero application JavaScript by default**. Enable hydration only on pages that need it.

| URL | What loads |
| --- | --- |
| `/dashboard` | Your existing SPA and router |
| `/help/` | Static HTML, readable with JavaScript off |
| `/calculator/` | Static HTML plus opt-in page hydration |

One Vite build. One `dist/`. No production SSR server.

## Quick start

Use an existing ESM project with Node.js ≥22.12, Vite `^8.4.4`, and either React + React DOM 19 or Vue `^3.5.0` with its official Vite plugin.

```sh
npm install -D sidepages
```

Choose one adapter. Add `pages()` after your framework plugin and keep your other Vite settings.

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
  return <h1>Help Center</h1>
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
  <h1>Help Center</h1>
</template>
```

<!-- /sidepages -->

### Try it

```sh
npx vite build
npx vite preview
```

Open `/help/` and inspect `dist/help/index.html`. Use `<a href="/help/">` to leave the SPA. SidePages builds separate pages, so your existing router routes stay client-rendered.

## Common options

| Goal | Configuration |
| --- | --- |
| 404 for unknown help pages | `pages({ staticScopes: ['/help/'] })` |
| Hydrate an existing calculator page | `pages({ hydrate: ['/calculator/'] })` |
| Build a static site without an SPA | `pages({ mode: 'static' })` |

**Deploy** Serve generated files first and configure the SPA fallback from `dist/sidepages.json`. [Hosting guide](https://jayzoou.github.io/sidepages/docs/deployment/)

**[Examples](https://jayzoou.github.io/sidepages/examples/)** [React Router](https://github.com/jayzoou/sidepages/tree/HEAD/examples/react-hybrid) · [Vue Router](https://github.com/jayzoou/sidepages/tree/HEAD/examples/vue-hybrid) · [Build a blog](https://jayzoou.github.io/sidepages/docs/blog/)

[Guide](https://jayzoou.github.io/sidepages/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/docs/api/) · [Migration](https://jayzoou.github.io/sidepages/docs/migration/) · [Benchmarks](https://jayzoou.github.io/sidepages/benchmarks/) · [MIT](LICENSE)
