# SidePages 1.0 API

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
