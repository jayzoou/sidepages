# SidePages 1.1 API

[简体中文](../zh-CN/api.md) · [Home](../../README.md)

1.x keeps these ESM imports, types, defaults and manifest version compatible. Internal modules, virtual IDs, file hashes, diagnostic events and exact error wording are private. Use one adapter per app. There is no root export.

## Plugin

```ts
import pages, { type Options, type PageHead, type HeadOnly, type PageData, type StaticPath } from 'sidepages/react'
// For Vue, import from sidepages/vue instead.
import type { Plugin } from 'vite'

const options: Options = {
  mode: 'hybrid',
  dir: 'src/static-pages',
  spa: { scope: '/' },
  staticScopes: [],
  hydrate: false,
}
const plugin: Plugin = pages(options)
```

Both adapters export `pages(options?: Options): Plugin`. Register it once after the official framework plugin. The example shows hybrid defaults.

| Option | Contract |
| --- | --- |
| mode | `'hybrid'` keeps the SPA. `'static'` requires at least one output page and omits spa and staticScopes. |
| dir | Child directory of the Vite root. Scans .tsx and .jsx for React or .vue for Vue. |
| spa | `{ scope: string }` matches whole segments. Non-root scopes cannot overlap pages or static scopes. Set the router base separately. |
| staticScopes | `string[]` of prefixes where missing pages return 404. |
| hydrate | `false` or [] disables hydration. `true` selects all ordinary pages. A string array selects exact generated URLs without base, query or fragment. |

Use an absolute Vite base like /site/. Page paths start and end with a slash. Dynamic values are normalized to NFC and encoded per segment. Copy encoded paths from the manifest. Keep SPA scopes off /api/, /assets/ and Vite internals. Generated pages take precedence over the root SPA. Root 404 is a separate error document.

## Page data

```ts
interface PageHead {
  title?: string
  description?: string
  canonical?: string
}
interface HeadOnly {
  head: PageHead
  props?: never
}
interface PageData<Props extends object = Record<string, unknown>> {
  props: Props
  head?: PageHead
}
interface StaticPath<Props extends object = Record<string, unknown>> extends PageData<Props> {
  params: Record<string, string>
}
```

A fixed page can have a sibling .data.ts exporting `load(): PageData | HeadOnly`. Dynamic pages require `getStaticPaths(): StaticPath[]`. Both allow promises, run once per module per build and time out after 30 seconds. Supply one raw string per parameter. Only props reach the component. Hydrated props must be public and JSON-safe.

```ts
// src/static-pages/help.data.ts
import type { HeadOnly } from 'sidepages/react'
export function load(): HeadOnly {
  return { head: { title: 'Help Center' } }
}
```

## Deployment

```ts
import { staticHandler, apacheRules, type Manifest, type ReadAsset } from 'sidepages/deploy'
```

- `staticHandler(site: Manifest, read: ReadAsset)` returns a reusable `(request: Request) => Promise<Response | null>`. Null delegates to the host. Missing declared pages throw.
- `ReadAsset` is `(file: string) => Response | null | Promise<Response | null>`. Use exact output paths and return null for missing files.
- `apacheRules(site: Manifest): string` produces Apache 2.4 directory rules for simple ASCII bases and fallback paths. It writes no files.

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

Use only trusted build manifests. URL keys exclude base. Output filenames are decoded relative paths without a leading slash. Serve only public files and configure MIME types, proxies and caching on the host.

## Added in 1.1.0

For 1.0.1, use the API above.

### MDX directories

Install `@mdx-js/rollup@^3.1.0` as a dev dependency and register this after the React or Vue plugin.

```ts
pages({ mode: 'static', dir: 'pages', mdx: true })
```

This maps `pages/Index.mdx` to the home page and `pages/help.mdx` to `/help/`. Only compile trusted source files. Other projects need no MDX dependency. If a plugin already compiles MDX, use `mdx: 'external'` to keep its remark, rehype and component settings. External Vue compilers need `jsxImportSource: 'vue'`. Enable only one compiler.

- Framework files still work alongside MDX. MDX recognizes index and Index by default, other files recognize index. Set `indexNames` to override the stems for all types. Output conflicts fail the build.
- Set `wrap` to a root-relative factory. Synchronous `resolvePage({ path, source })` can return `{ wrap, head }`, undefined or false to skip. Paths omit base, sources are root-relative and 404 uses /404.html. Both the callback and factory receive the template path for dynamic pages, e.g. `/posts/[slug]/`. Supply per-URL props and overriding head fields in the data module.
- Explicit entries support the mdx compiler setting. The directory options dir, wrap, indexNames and resolvePage cannot be combined with entries.

### Explicit entries and asset reports

```ts
pages({
  mode: 'static',
  mdx: true,
  document: { lang: 'en', viewport: 'width=device-width, initial-scale=1' },
  entries: () => [
    { path: '/', source: 'pages/Index.mdx', wrap: 'src/site.tsx', head: { lang: 'zh-CN', robots: 'noindex' } },
  ],
  hydrate: ['/'],
  onPagesResolved(rows) { console.table(rows) },
})
```

- Both adapters export `PageEntry` and `ResolvedPage`. Choose either `dir` or `entries()`. Return a readonly array or a promise. Enumeration runs once per build and refreshes on file additions and removals in dev.
- Use canonical encoded paths with leading and trailing slashes. Omit base, query and hash. Resolve `source` and optional `wrap` relative to Vite root. Default-export a component and a `({ path, Page }) => Component` factory respectively. Keep file discovery for data companions, dynamic templates and the special 404.
- `document` sets lang, viewport and icon defaults. Use an HTTP(S) icon or a root path including base. Component icons and viewport take priority. Set lang and robots in page head. Avoid competing declarations of a single tag during hydration.
- Builds await the optional `onPagesResolved` callback. Each readonly record includes path, root-relative source, HTML output, hydration entry, direct static imports, statically reachable chunks containing the source, and ordered css. Output names are relative to outDir. Unhydrated pages have a null entry and empty JS lists. The deployment manifest stays unchanged.

### Build cache and memory

- Builds with `mdx: true` cache the built-in transform and source map by default. Set `mdxCache: false` to opt out. Dev servers and `mdx: 'external'` bypass this cache. Imports and downstream plugins still run on a hit.
- Keep Vite's `cacheDir/sidepages` private to trusted builds. Each project, adapter and target (client, SSR or render) has a separate snapshot. Keys include module ID, source, compiler metadata, lockfile, Node and mode. Snapshots are capped at 32 MiB, skipping records above 1 MiB. Cold writes cost time. Unavailable or corrupt entries fall back to compilation. Clear this cache after patching dependencies without changing versions or the lockfile.
- For deterministic pages only, opt in with `renderCache: 'content-v1'`. Builds reuse rendered markup by URL, source, base, hydration, cloneable props and emitted SSR code including evaluated static and lazy imports. Loaders, compilation, head, assets, manifest and HTML output still run. Bump the key when environment, files, remote data or external dependencies change. Leave it off for clocks, randomness or render side effects.
- Automatic workers start at 2,500 pending pages. Shared graphs use batches of 1,250, standalone entries 2,500 and reused standalone templates start at 5,000 with batches of 5,000. Up to two batches overlap with at least four available CPUs and no data modules. Set `renderBatchSize: 1000` for serial batches or `false` for main-thread globals or custom loaders. Props with functions or accessors bypass page caching and keep the build on the main thread. Batching does not cap compiler or output memory.
- Vue builds with at least 2,500 templates isolate SSR compilation in a child process when using a Vite config file, no inline plugins, transferable options and no MDX. Other builds compile in process. A private temporary file trades disk I/O and startup time for memory reclamation. Set `renderBatchSize: false` to disable both compiler and worker isolation for process-local plugins or restricted environments.
- Static Vue rebuilds with `renderCache`, a manifest and no hydration may scan at `buildEnd` to overlap isolated compilation with output cleanup. Generate sources earlier or disable isolation. This excludes `entries` and `resolvePage`.
