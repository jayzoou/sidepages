# Check existing SPA URLs and deployed pages

[简体中文](check-routes.zh-CN.md) · [Sample routes](../examples/route-check.json) · [Validation](validation-1.2-dev.zh-CN.md)

An in-app link can still open Settings while a refresh lands on a public HTML page at the same URL. Both can return HTTP 200. The SidePages 1.2 development tool checks the build, the HTTP response and, optionally, the view after JavaScript runs.

## Try it from this repository

Use Node.js 22.12 or newer.

```sh
npm ci
npm run build:check
npm run build:examples
node local-pack/sidepages-check.mjs --dist examples/react-hybrid/dist --routes examples/route-check.json
node local-pack/sidepages-check.mjs --dist examples/vue-hybrid/dist --routes examples/route-check.json
```

Copy the generated `local-pack/sidepages-check.mjs` to `tools/` in your project. The experimental CLI is distributed separately from the npm plugin and works with a v1 manifest. It leaves the application, router and public build unchanged.

## Protect concrete addresses

Create a private `routes.json`. Supply paths without the Vite base. Include synthetic callback parameters and representative instances of dynamic routes. Hash fragments are only visible to the browser.

```json
{
  "staticPrefixes": ["/help/"],
  "routes": [
    { "url": "/settings", "expect": "spa", "view": { "selector": "main h1", "text": "Settings" } },
    { "url": "/callback?state=example", "expect": "spa" },
    { "url": "/help?from=app#billing", "expect": "static", "text": "Help Center" },
    { "url": "/help/retired/", "expect": "404" },
    { "url": "/assets/missing.js", "expect": "404" },
    { "url": "/health.txt", "expect": "asset", "mime": "text/plain" }
  ]
}
```

Run after a production build. No network requests are made by default.

```sh
npm run build
node tools/sidepages-check.mjs --routes routes.json --dist dist
```

- The checker uses the production matcher, canonical redirects and file precedence. A protected route mismatch fails the check. Reserved and delegated paths need separate upstream checks.
- Optionally provide `--previous artifacts/last/sidepages.json`. Added and removed pages, base, SPA fallback and scope changes produce warnings. `staticPrefixes` suppresses addition warnings under those prefixes. It cannot override a protected URL.
- For source filenames, save the array from `onPagesResolved` as private JSON and use `--sources pages.json`. Keep this file and reports outside the deployed directory.
- Exit 0 means all declared checks passed. Exit 1 indicates a mismatch or request failure. Exit 2 indicates an invalid configuration or setup failure. Use `--json` to capture the report, including input indices, predictions, responses, script checks and failures.

## Verify the same build after deployment

```sh
npm install -D playwright-core
npx playwright-core install chromium
node tools/sidepages-check.mjs --routes routes.json --dist dist \
  --origin https://staging.example.org --browser --json > check-result.json
```

Only provide a trusted HTTP(S) origin. The tool adds the manifest base. If the table has no `view` checks, omit `--browser` and the Playwright setup.

1. HTTP checks send GET and HEAD. They check statuses, media types, expected 308 destinations and query preservation. Only the predicted redirect destination is requested. The tool compares parsed HTML including body, attributes, scripts and hydration data against the build. Optional `text` checks a case-sensitive substring of normalized body text. Script payloads and titles cannot satisfy it. Same-origin JS entry files under base are checked for MIME and exact bytes. Each HTTP request has a 10 second timeout and an 8 MiB response limit.
2. `view` requires `--browser` for live checks. Each view uses a fresh Chromium context. Both a direct visit and reload must show the expected final URL, status and one visible matching element with the exact text after whitespace normalization. A shell-only HTTP check cannot confirm which SPA view rendered. Use a prepared context to reproduce a returning visitor with an old Service Worker, as in the [browser tests](../tests/check-browser.mjs).
3. Conflicts detected locally skip network requests for that row. A wrong static homepage at login often indicates an outdated Nginx fallback. Check whether the manifest specifies `__spa.html`. Exclude static pages from Workbox navigation fallbacks. Keep missing assets out of HTML rewrites.

The checks are strict. HTML or JS rewritten by a CDN may differ from your build. Inspect the source of changes before accepting a deployment. Query strings and fragments are masked in reports, but paths and source filenames can still identify private features. Browser checks execute the site's code. Use synthetic data and a trusted environment.
