# SidePages 1.1 API reference

[简体中文](../zh-CN/api.md) · [Quick start](../../README.md)

`pages()` keeps your SPA and scans `src/static-pages/`. A `help.tsx` or `help.vue` file produces `dist/help/index.html` at `/help/` with zero application JS by default.

```ts
import react from '@vitejs/plugin-react'
import pages from 'sidepages/react'

export default {
  plugins: [react(), pages()],
}
```

For Vue, use `sidepages/vue` and `[vue(), pages()]`. Both adapters default-export `pages(options?: Options): Plugin`. Register it once after your framework plugin. Existing router views stay client-rendered.

## Common options

Replace `pages()` above. Combine options in one object.

| Goal | Configuration |
| --- | --- |
| Scan another directory | `pages({ dir: 'pages' })` |
| Hydrate an existing calculator | `pages({ hydrate: ['/calculator/'] })` |
| Return 404 for missing help articles | `pages({ staticScopes: ['/help/'] })` |
| Limit SPA fallback to the app | `pages({ spa: { scope: '/app/' } })` |
| Include MDX (requires a compiler) | `pages({ mdx: true })` |
| Build without an SPA | `pages({ mode: 'static' })` |

`mode` defaults to `'hybrid'`. With `'static'`, generate at least one page and omit `spa` and `staticScopes`. Hydration still works. A custom `dir` replaces the default directory and must be a child of the Vite root.

## Routing and 404s

Assume `/help/` is the only generated page. Compare direct visits with three configurations.

- **Default** · `spa.scope` is `'/'` and `staticScopes` is `[]`. Unknown HTML paths load the SPA.
- **Help** · `staticScopes: ['/help/']` returns 404 for missing help articles.
- **App** · `spa: { scope: '/app/' }` limits SPA fallback to `/app/` and its children.

| Path | Default | Help | App |
| --- | --- | --- | --- |
| `/help/` | HTML | HTML | HTML |
| `/help/missing/` | SPA | 404 | 404 |
| `/dashboard` | SPA | SPA | 404 |
| `/app/dashboard` | SPA | SPA | SPA |

Generated pages win. Scopes match whole segments. Keep non-root SPA scopes clear of static pages, static scopes, `/api/`, `/assets/` and Vite internals. Set your router base separately. Use plain `<a>` links to visit static pages and configure [production rewrites](deployment.md).

## Page hydration

Hydration makes the entire HTML page interactive. `hydrate` defaults to `false`. Use `[]` to disable it, `true` for all ordinary pages or `string[]` for exact generated URLs. The SPA and standalone `404.html` never hydrate.

[Create the calculator page](guide.md#hydration) first. This configuration also returns 404 for missing help articles.

```ts
pages({
  staticScopes: ['/help/'],
  hydrate: ['/calculator/'],
})
```

With Vite `base: '/site/'`, visitors open `/site/calculator/` but the option is still `'/calculator/'`.

- Copy a path from `pages` in `dist/sidepages.json`. Keep the trailing slash and omit base, query and fragment. `'/calculator'` or a missing page fails the build.
- Use an expanded URL like `'/blog/first/'`. Template paths like `'/blog/[slug]/'` and wildcards cannot select multiple pages.
- SPA state, plugins and the router are separate. All hydrated props are public and must round-trip through JSON.

## Pages and data

Default-export components from the page directory. React scans `.tsx` and `.jsx`, Vue scans `.vue`.

| File | Purpose |
| --- | --- |
| `help.tsx` | Generates `/help/` |
| `help.data.ts` | Optional, exports `load()` |
| `blog/[slug].tsx` | Generates a page per slug |
| `blog/[slug].data.ts` | Required, exports `getStaticPaths()` |
| `404.tsx` | Generates the error document `404.html` |

```ts
// src/static-pages/help.data.ts
export function load() {
  return { head: { title: 'Help Center' } }
}
```

```ts
// src/static-pages/blog/[slug].data.ts
export function getStaticPaths() {
  return [{
    params: { slug: 'first' },
    props: { title: 'First post' },
  }]
}
```

The second example generates `/blog/first/`. Each `params` value is a raw, nonempty path segment. The component receives only `props`, here `{ title: 'First post' }`. Both functions may return promises, run once per module per build and time out after 30 seconds.

| Return type | Fields |
| --- | --- |
| `load()` → `PageData<Props>` or `HeadOnly` | `{ props, head? }` or `{ head }` |
| `getStaticPaths()` → `StaticPath<Props>[]` | Each item is `{ params, props, head? }` |

`Props` is an object and `params` is a `Record<string, string>`. Data module `head` values override page metadata field by field.

## Document and metadata

Set the site language with `pages({ document: { lang: 'en' } })`. `document` also accepts `viewport` and `icon` strings. Component tags take priority. Use `head` for per-page metadata.

```ts
interface PageHead {
  lang?: string
  robots?: string
  title?: string
  description?: string
  canonical?: string
}
```

Use HTTP(S) URLs or root paths including the deployment base for `icon` and `canonical`, e.g. `/site/icon.svg`. Avoid declaring a tag in both the component and configuration during hydration.

## MDX and layouts

`mdx` defaults to `false`. Run `npm install -D @mdx-js/rollup@^3.1.0` and use `pages({ mdx: true })` to map `src/static-pages/faq.mdx` to `/faq/`. Compile only trusted sources. With an existing MDX plugin, use `mdx: 'external'`. External Vue compilers need `jsxImportSource: 'vue'`.

Directory options also apply to framework components.

| Option | Behavior |
| --- | --- |
| `indexNames` | Readonly array of filename stems for directory indexes. Defaults to `index`, plus `Index` for MDX. A custom list applies to all types |
| `wrap` | Module path relative to Vite root. Default-export a `({ path, Page }) => Component` factory |
| `resolvePage({ path, source })` | Runs synchronously once per template. Return `{ head?, wrap? }` to override, `undefined` for defaults or `false` to skip |

`source` is relative to Vite root. `path` omits base and uses `/404.html` for the error page. Dynamic callbacks and wrappers receive paths like `/blog/[slug]/`. Use `getStaticPaths()` for per-URL data.

## Explicit entries

Map Help to `/support/` without scanning. For Vue use `.vue`.

```ts
pages({
  entries: () => [{
    path: '/support/',
    source: 'src/static-pages/help.tsx',
  }],
})
```

`entries()` returns `readonly PageEntry[]` or a promise. Each entry needs `path` and `source`. Optional fields are `wrap` and `head`. Use encoded paths with leading and trailing slashes, without base, query or fragment. Resolve modules from Vite root.

Builds call `entries()` once. Dev repeats it on file additions, removals and, since 1.1.3, document misses outside a dedicated `spa.scope`. Keep it fast and repeatable.

`entries` supports `mdx` and excludes top-level `dir`, `indexNames`, `wrap` and `resolvePage`. Use directory scanning for data files, dynamic templates and the special 404.

## Build reports and caching

`onPagesResolved(pages)` receives `readonly ResolvedPage[]` at build time and may return a promise. Each row has `path`, `source`, HTML `output`, hydration `entry`, direct static `imports`, statically reachable `chunks` containing the source and ordered `css`. Output paths are relative to `outDir`. Without hydration, `entry` is `null` and both JS lists are empty. Reports stay separate from the deployment manifest.

| Option | Default and usage |
| --- | --- |
| `mdxCache` | `true`, caches the built-in MDX compiler output during builds |
| `renderCache` | Off. For deterministic pages set a nonempty version key like `'content-v1'`. Bump it when external inputs change |
| `renderBatchSize` | Automatic. Set a positive integer for pages per batch or `false` to disable render workers and Vue compiler isolation |

See [advanced build settings](guide.md#build-options).

## Deployment

```ts
import {
  staticHandler,
  apacheRules,
} from 'sidepages/deploy'
```

`Manifest` describes `dist/sidepages.json`. Deploy a trusted manifest and public files from the same build. Use an absolute Vite `base` like `/` or `/site/`. Keys in `pages` omit base. Values are decoded relative output paths.

```ts
interface Manifest {
  version: 1
  base: string
  pages: Record<string, string>
  staticScopes: string[]
  spa: { scope: string; fallback: string } | null
  notFound: string | null
}
```

- `staticHandler(site: Manifest, read: ReadAsset)` returns `(request: Request) => Promise<Response | null>`. Null delegates to the host. Missing declared pages throw.
- `ReadAsset` takes an exact filename (`file: string`) and returns a `Response` with the right MIME type or `null` for a missing file. Promises are supported.
- `apacheRules(site: Manifest): string` generates Apache 2.4 directory rules for simple ASCII bases and fallback paths. The caller writes the file.

## Imports and compatibility

Use ESM. Both `sidepages/react` and `sidepages/vue` export the types `Options`, `PageHead`, `PageData`, `HeadOnly`, `StaticPath`, `PageEntry` and `ResolvedPage`. Import `Manifest` and `ReadAsset` from `sidepages/deploy`.

1.x preserves public imports, types, defaults and manifest version. There is no root `sidepages` export. Internal modules, virtual IDs, hashes, diagnostics and error wording are private.
