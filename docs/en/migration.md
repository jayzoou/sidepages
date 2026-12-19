# Migrating to SidePages 1.1

[简体中文](../zh-CN/migration.md) · [Home](../../README.md)

## From 0.5

Keep your adapter, router and version 1 manifest. Save the previous lockfile, whole deployment and routing config for rollback.

1. Run `npm install -D sidepages@1` in the app.
2. Check absolute path base and scope. Remove double slashes, dot segments, query strings and fragments. Avoid API, asset and Vite paths. Omit spa and staticScopes in static mode.
3. Remove index.html path segments, fix public file casing and use imports or external assets if copyPublicDir is disabled. Remove script preloads from static documents and ensure hydrated data round-trips through JSON.
4. Type-check, build, preview and inspect base, pages, spa.fallback, staticScopes and notFound in sidepages.json. Regenerate Apache rules or rebuild the Worker with the same manifest and files.
5. Check GET and HEAD on staging, including redirects, query strings, missing files, deep links and APIs. Read an article with JS disabled and test interactions with JS enabled. Switch routing and files together and retain old hashed assets for cached pages.

## From an earlier 1.0 candidate

Refresh hosting rules. Dotted usernames and versions can reach the SPA. Known asset suffixes stay reserved. Handle extra file types upstream. Explicit refusal of HTML prevents SPA fallback. Development loads matching templates on demand. Run a full build to validate all conflicts and hydration targets.

## Older projects

Keep 0.1 fixed pages. Add matching .data.ts files for dynamic routes. 0.2 and 0.3 pages stay static by default. Use the official Vite plugin and a single SidePages adapter. Keep 0.4 hydration URLs free of the deployment base and review every public prop.

For vite-react-static, keep Vite and the SPA, extract Node-renderable components into src/static-pages and move loaders into sibling .data.ts files. Use `pages({ mode: 'static' })` for static-only sites. Use Vite dev, build and preview. The old CLI, client API and image optimization are outside SidePages. Use document links and update [production rewrites](deployment.md).

## Upgrading an older Vite app

Keep the previous lock and output. Inspect the installed stack with `npm ls vite react react-dom vue @vitejs/plugin-react @vitejs/plugin-vue`. Align Vite, framework and CSS plugin peers together. Run `npm install --package-lock-only`, review the diff and verify with `npm ci` and production preview. Resolve conflicting peer ranges on `ERESOLVE`. Keep the old build if the toolchain cannot move yet.

## From 1.0.1 to 1.1.0

Check that existing static pages still load without JS. Compare routes, redirects and metadata before enabling new features.

Keep the current configuration and manifest v1. Enable `renderCache` only for deterministic pages. With an existing MDX compiler, use `pages({ dir: 'pages', mdx: 'external' })`. Reuse layouts and routers with `wrap` and `resolvePage`. Choose [explicit entries](api.md) for custom URLs. Keep the URL map, router, redirects and metadata checks. Restore the matching lock, config and output together for rollback.
