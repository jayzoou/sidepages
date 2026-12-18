# Hosting SidePages

[简体中文](../zh-CN/deployment.md) · [Home](../../README.md)

Deploy only the app's dist/ directory. Hosts need routing rules based on the public `sidepages.json` produced by the same build. Preview already applies these rules.

1. Handle APIs, proxies and actual files. Missing assets must return 404.
2. Redirect a generated page's /help and /help/index.html to /help/ with 308, preserving the query string. Serve its directory index.
3. For unknown paths under staticScopes, return status 404 with the custom error document when available.
4. Rewrite only remaining HTML navigations within spa.scope to spa.fallback. Otherwise return 404.

| Layout | SPA fallback |
| --- | --- |
| Root SPA | index.html |
| Root SPA with a static homepage | __spa.html |
| SPA under /app/ | app/index.html |
| Static site | None |

Generated pages win over client routes. Check your router for collisions. Dotted paths like /users/jay.z and /versions/1.2 can enter the SPA. Reserve other asset types upstream if needed. For SPA fallback, the most specific HTML match in Accept wins (text/html, text/*, */*). For example, `text/html;q=0, */*` excludes HTML.

## Nginx

Include the [hybrid example](../../examples/nginx/hybrid.conf) inside the http block after mime.types. This filesystem template assumes root deployment, a root SPA and `staticScopes: ['/help/']`. Change listen, root and the API placeholder. With a static homepage, set the @spa fallback to /__spa.html. Remove the two custom error directives if there is no 404.html. Adapt other bases and scopes to match the manifest. Run `nginx -t`. For a static blog see examples/static-blog/nginx.conf in the checkout.

## Apache 2.4

Generate per-directory rules with the current manifest. This script stops if the file already exists.

```js
// deploy.mjs
import { readFile, writeFile } from 'node:fs/promises'
import { apacheRules } from 'sidepages/deploy'

const site = JSON.parse(await readFile('dist/sidepages.json', 'utf8'))
await writeFile('dist/.htaccess', apacheRules(site), { flag: 'wx' })
```

Run `npx vite build && node deploy.mjs`. Copy the output including .htaccess to the corresponding directory under the document root. Enable mod_rewrite, mod_dir, MIME types, FileInfo, Indexes, Options and FollowSymLinks or equivalent. Set up reverse proxies outside these rules.

Regenerate rules after page changes. The generator accepts simple ASCII base and fallback paths and emits per-page rules. Prefer a lookup table on large sites. Apache can produce absolute same-origin redirects, lowercase percent escapes or reject malformed requests before rules run.

## Fetch or Worker

Bundle the manifest with the handler. The example assumes a FILES object store keyed by exact relative output paths, including MIME metadata.

```js
import { staticHandler } from 'sidepages/deploy'
import site from './dist/sidepages.json' with { type: 'json' }

export default {
  async fetch(request, env) {
    const serve = staticHandler(site, async (file) => {
      const object = await env.FILES.get(file)
      if (!object) return null
      const headers = new Headers()
      object.writeHttpMetadata(headers)
      return new Response(object.body, { headers })
    })
    return (await serve(request)) ?? new Response(null, { status: 404 })
  },
}
```

Read only public files, return null for a miss and disable storage-level SPA fallback. The handler delegates APIs, other methods than GET/HEAD and requests outside base by returning null. Handle custom proxies first. Frameworks and loaders do not run at request time. Private deployment checks use an in-memory table of synthetic files.

## Verify on the target

Check GET and HEAD with real URLs, redirects, missing assets, HTML exclusions, static misses, deep links and a subdirectory base. Verify MIME types, caching, CDN, external links and proxies separately. The full matrix is R01–R12 in docs/sidepages-design.zh-CN.md in the source tree.
