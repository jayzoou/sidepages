# SidePages

English · [简体中文](https://github.com/jayzoou/sidepages/blob/main/docs/zh-CN/quick-start.md) · [Website](https://jayzoou.github.io/sidepages/) · [Docs](https://jayzoou.github.io/sidepages/docs/) · [Playground](https://jayzoou.github.io/sidepages/playground/)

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

Run `npm run dev`, open `/help/`, edit the heading and refresh. Stop the server, then run `npm run build` and `npm run preview`. Without npm scripts, run these commands.

```sh
npx vite
npx vite build
npx vite preview
```

Open `/help/` and inspect `dist/help/index.html`. Use `<a href="/help/">` to leave the SPA. Existing SPA routes stay client-rendered.

In preview, disable JavaScript and reload Help. Confirm the heading is visible and `dist/sidepages.json` lists `/help/` under `pages`. Re-enable scripts and reload an existing SPA deep link. A 200 alone can be the SPA fallback.

SidePages builds this docs site. Browser tests measured 0 application script requests and 0 B of app JS on Help. SidePages 1.1.0 packs to about 48 KiB with one production dependency.

### MDX (requires SidePages 1.1)

Install `@mdx-js/rollup@^3.1.0` as a dev dependency, use `pages({ dir: 'pages', mdx: true })` and write `pages/help.mdx` for `/help/`. With an existing MDX plugin, use `mdx: 'external'`. Other projects need no compiler.

## Common options

| Goal | Configuration |
| --- | --- |
| 404 for unknown help pages | `pages({ staticScopes: ['/help/'] })` |
| Hydrate an existing calculator page | `pages({ hydrate: ['/calculator/'] })` |
| Build a static site without an SPA | `pages({ mode: 'static' })` |

**Deploy** Serve generated files first and configure the SPA fallback from `dist/sidepages.json`. [Hosting guide](https://jayzoou.github.io/sidepages/docs/deployment/)

**[React Router and Vue Router examples](https://jayzoou.github.io/sidepages/examples/)** · [Build a blog](https://jayzoou.github.io/sidepages/docs/blog/)

[Guide](https://jayzoou.github.io/sidepages/docs/getting-started/) · [API](https://jayzoou.github.io/sidepages/docs/api/) · [Migration](https://jayzoou.github.io/sidepages/docs/migration/) · [Benchmarks](https://jayzoou.github.io/sidepages/benchmarks/) · [MIT](LICENSE)
