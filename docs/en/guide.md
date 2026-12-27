# Using SidePages

[简体中文](../zh-CN/guide.md) · [Home](../../README.md)

## Install

Run this in your existing Vite app, then follow the [quick start](../../README.md) for React or Vue.

```sh
npm install -D sidepages
```

If you see `Windows 8.3 short path`, run `node -p "require('node:fs').realpathSync.native(process.cwd())"` in the project. Reopen your terminal at that full path and check the Vite root and config paths. Rebuild and test SPA deep links, reloads and interactions in preview. A successful build can still yield a blank page.

## Explore the examples

In the checkout, run `npm run dev` for React Router, `npm run dev:vue` for Vue Router, or `npm run dev:blog` for the static blog. For production output run `npm run build:examples`, then `npm run preview`, `npm run preview:vue` or `npx vite preview examples/static-blog`. The examples use Node 22.22.2, npm 10.9.7, Vite 8.4.4, React 19.3.1 and Vue 3.5.48.

Try the counter and lazy settings route under `/dashboard`, open `/help/` with JavaScript disabled, then enable it and change the monthly charge from ¥60 to ¥80 on `/calculator/`. Measure scripts in production preview. Development includes the Vite client.

## Choose page URLs

`pages()` keeps your SPA and scans `src/static-pages/` for default-exported React components (`.tsx`, `.jsx`) or Vue files (`.vue`). Use `pages({ dir: 'pages' })` to scan `pages/` under the Vite root instead.

| File | URL |
| --- | --- |
| `help.tsx` | `/help/` |
| `help/index.tsx` | Also `/help/`. Choose one |
| `blog/[slug].tsx` | Listed by the sibling `.data.ts`, e.g. `/blog/first/` |
| `404.tsx` | Error document at `/404.html` |

Dot and underscore prefixes, tests and data files are ignored. Keep shared components outside the directory. Use a standard Vite app build and an absolute base like `/` or `/site/`. Custom multi-entry builds, library mode, build watch and automatic prerendering of existing router views are unsupported.

### Static mode

```ts
pages({ mode: 'static' })
```

Generate at least one page. No SPA entry or router is required. Omit `spa` and `staticScopes`. You can still hydrate individual pages.

### Add MDX

```sh
npm install -D @mdx-js/rollup@^3.1.0
```

```ts
pages({ mdx: true })
```

Add `src/static-pages/faq.mdx` with `# FAQ` and visit `/faq/`. Existing components still work. With an existing MDX compiler use `mdx: 'external'`. See the [API reference](api.md).

<a id="hydration"></a>

## Hydrate a calculator

Add a calculator that shows ¥60 per month in the initial HTML and updates to ¥80 on click. Help still loads zero application JS.

Create the data file and choose one framework for the component.

```ts
// src/static-pages/calculator.data.ts
export function load() {
  return { props: { price: 20 }, head: { title: 'Calculator' } }
}
```

```tsx
// src/static-pages/calculator.tsx
import { useState } from 'react'

export default function Calculator({ price }: { price: number }) {
  const [count, setCount] = useState(3)
  return <button onClick={() => setCount(count + 1)}>Monthly ¥{count * price}</button>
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
  <button @click="count++">Monthly ¥{{ count * price }}</button>
</template>
```

### Enable interaction

Replace `pages()` in Vite with the following call, open `/calculator/` and click the button.

```ts
pages({ hydrate: ['/calculator/'] })
```

- Choose a generated URL from `dist/sidepages.json`, with a trailing slash and no base, query or fragment. Unknown targets fail the build. Use `/blog/first/` for dynamic pages. Selected URLs from one template share a client entry.
- React uses `hydrateRoot` and Vue uses `createSSRApp` to hydrate the whole page inside `#sidepages-root`. Keep the first render identical. SPA state, plugins and router are separate. Move browser-only code to `useEffect` or `onMounted`.
- **Every hydrated prop is public**, including fields you never display. Use plain JSON data that round-trips losslessly. Convert dates to strings and keep secrets in loaders. Client code cannot import `.data.ts` or Node-only modules.
- Vue may ship separate runtimes for the SPA and hydration. Deploy all of `dist/assets/`.
- Keep CSS splitting enabled when hydrating pages alongside an SPA. With `build.cssCodeSplit: false`, global page rules can hide the SPA login button. SidePages warns and respects your setting. If you need one stylesheet, use CSS Modules, Vue scoped styles or page-specific selectors. Check login and lazy routes after building.
- Keep pages outside `/assets/`. Some hosts only serve files there and may return 404 even if preview works.

<a id="blog"></a>

## A static blog from scratch

Run these commands in an empty directory.

```sh
npm init -y
npm pkg set type=module
npm install react@19.3.1 react-dom@19.3.1
npm install -D vite@8.4.4 @vitejs/plugin-react@6.3.1 sidepages
```

Create these six files. No SPA entry or router is required.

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
  { slug: 'first', title: 'First post', description: 'Opening', paragraphs: ['Welcome.'] },
  { slug: 'second', title: 'Second post', description: 'Follow-up', paragraphs: ['You can read static HTML immediately.'] },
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
    head: { title: 'Dev notes' },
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
    <a href="../../">Home</a>
  </article>
}
```

<!-- /sidepages -->

Run `npx vite build` and `npx vite preview`. Follow the links to `/blog/first/` and `/blog/second/` and back with JavaScript off. Expect a 404 at `/blog/missing/`.

## Data and troubleshooting

- Fixed pages may export load in a sibling .data.ts. Dynamic pages require getStaticPaths. Each named segment, including in nested paths like `[lang]/blog/[slug]/index.vue`, takes one raw nonempty string. Omit separators, query strings, percent signs and dot segments. Duplicate paths, case conflicts and public file collisions fail the build.
- Components receive only props. Pass slugs explicitly. A head field overrides the component's corresponding metadata. Include the base in a root-relative canonical. Non-hydrated props are not embedded automatically. All content, metadata, URLs and public files are public.
- Development loads matching templates on demand. Failed loaders can be retried. A dynamic template matching the URL shape still needs to enumerate paths. Local imports trigger invalidation. Touch the data module or restart after external API or direct filesystem changes.
- If a refresh shows the SPA, check sidepages.json and the [hosting rules](deployment.md). For `window is not defined`, check top-level imports too.

Run `npm run release:check` in the checkout with Apache 2.4 and matching Chromium. Run `npm run test:nginx` separately for the hybrid Nginx example.

<a id="local"></a>

## Build a local tarball

From a SidePages checkout, use a fresh output folder.

```sh
npm ci
node scripts/pack.mjs
```

The staged package links to the full history and earlier migration steps. Use the printed version for `<version>`. In your app, run `npm install -D "/path/to/sidepages/local-pack/sidepages-<version>.tgz"` and follow the [quick start](../../README.md). Only your own framework and its official Vite plugin are needed.

<a id="build-options"></a>

## Advanced build settings

- **MDX cache.** The built-in compiler caches JS and source maps during builds. Import resolution and downstream plugins still run on hits. Dev servers and external compilers bypass this cache. Keep `cacheDir/sidepages` private to trusted builds. Snapshots are capped at 32 MiB, skipping records above 1 MiB. Clear caches after patching dependencies without changing versions or the lockfile.
- **Page cache.** For deterministic pages opt in with `pages({ renderCache: 'content-v1' })`. Hits skip rendering only. Loaders, compilation, metadata, assets, HTML and manifest output still run. Bump the key when environment, dependencies, files or remote inputs change. Leave it off for clocks, randomness or render side effects.
- **Batches.** Workers start at 2,500 pending pages. Set `renderBatchSize: 1000` for serial batches of 1,000. Props with functions or accessors force main-thread rendering and bypass caching for those pages. Batching does not cap compiler or output memory.
- **Vue isolation.** From 2,500 templates, SSR compilation can run in a child process with a Vite config file, transferable settings, no inline plugins and no MDX. Cached static Vue directory rebuilds with a manifest and no hydration may scan at `buildEnd`. Generate sources beforehand. Set `renderBatchSize: false` to disable isolation and workers when plugins rely on process state or subprocesses are unavailable.
