# Using SidePages

[简体中文](../zh-CN/guide.md) · [Home](../../README.md)

## Install

Run this in your existing Vite app, then follow the [quick start](../../README.md) for React or Vue.

```sh
npm install -D sidepages
```

## Explore the examples

In the checkout, run `npm run dev` for React Router, `npm run dev:vue` for Vue Router, or `npm run dev:blog` for the static blog. For production output run `npm run build:examples`, then `npm run preview`, `npm run preview:vue` or `npx vite preview examples/static-blog`. The examples use Node 22.22.2, npm 10.9.7, Vite 8.4.4, React 19.3.1 and Vue 3.5.48.

Try the counter and lazy settings route under `/dashboard`, open `/help/` with JavaScript disabled, then enable it and change the monthly charge from ¥60 to ¥80 on `/calculator/`. Measure scripts in production preview. Development includes the Vite client.

## Choose page URLs

Put default-exported React components (.tsx or .jsx) or Vue single-file components (.vue) under `src/static-pages/`. Map `index.tsx` to the directory root, `about.tsx` to `/about/` and root `404.tsx` to the error document. Keep shared components outside the directory. Dot and underscore prefixes, test and data files are ignored.

- In hybrid mode, keep your SPA's original index.html. An ordinary `<a href="/help/">` loads the new document. Client-side router links can intercept navigation. Include `import.meta.env.BASE_URL` for subdirectory deployments.
- Use `pages({ staticScopes: ['/help/'] })` to return 404 for missing help pages. Otherwise a root SPA handles unknown HTML navigations. Use `pages({ spa: { scope: '/app/' } })` to confine the SPA and configure your router accordingly.
- Use a standard Vite app build and absolute path base. Custom multi-entry builds, library mode, build watch, automatic prerendering of existing router routes and image processing are outside 1.x.

## Hydrate a calculator

Change the plugin call to `pages({ hydrate: ['/calculator/'] })`. Add the data file and **one** component.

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

The document contains HTML first. React uses hydrateRoot and Vue uses createSSRApp inside `#sidepages-root`. Keep the initial render identical. Move access to window and browser-only imports into useEffect or onMounted. SPA state, router and plugins are separate. Vue can ship distinct optimized runtimes for the SPA and hydration. Keep all built assets.

Use exact expanded URLs such as `/blog/first/`, including the trailing slash and excluding the base. Unknown targets fail the build. Selected URLs from one template share a client entry. The SPA and error document never hydrate. Static mode also supports hydration.

**Every hydrated prop is public.** Use plain JSON data, convert dates to strings and keep secrets in loaders. Cycles, undefined, functions, BigInt, non-finite numbers, negative zero, sparse arrays and custom instances cannot round-trip. Keep data modules and Node code out of client imports.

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
mkdir local-pack
npm pack --pack-destination local-pack
```

Replace `<version>` with the version printed by npm. In your app, run `npm install -D "/path/to/sidepages/local-pack/sidepages-<version>.tgz"` and follow the [quick start](../../README.md). Only your own framework and its official Vite plugin are needed.

### MDX in 1.1.0

Run `npm run dev:mdx` or `npm run dev:vue-mdx` in the checkout. For your own project, see the [MDX options](api.md) before choosing a compiler.
