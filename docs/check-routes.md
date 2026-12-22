# Check existing SPA URLs and deployed pages

[简体中文](check-routes.zh-CN.md) · [Sample routes](../examples/route-check.json) · [Validation](validation-1.2-rc.zh-CN.md)

An in-app link can still open Settings while a refresh lands on a public HTML page at the same URL. Both can return HTTP 200. SidePages 1.2.0 checks the build, the HTTP response and, optionally, the view after JavaScript runs.

## Download the CLI

Use Node.js 22.12 or newer. Download the standalone script and its checksum from [GitHub Releases](https://github.com/jayzoou/sidepages/releases/tag/v1.2.0). Only the plugin is published on npm. On macOS or Linux, run these commands from your project root with an unused `tools/sidepages-check.mjs` and `tools/SHA256SUMS` path.

```sh
mkdir -p tools
(
  cd tools || exit 1
  base=https://github.com/jayzoou/sidepages/releases/download/v1.2.0
  curl -fLO "$base/sidepages-check.mjs" &&
  curl -fLO "$base/SHA256SUMS" &&
  shasum -a 256 -c SHA256SUMS &&
  node sidepages-check.mjs --version
)
```

## Try it from this repository

```sh
npm ci
npm run build:check
npm run build:examples
node local-pack/sidepages-check.mjs --dist examples/react-hybrid/dist --routes examples/route-check.json
node local-pack/sidepages-check.mjs --dist examples/vue-hybrid/dist --routes examples/route-check.json
```

Copy the generated `local-pack/sidepages-check.mjs` to `tools/` in your project. The CLI is distributed separately from the npm plugin and works with a v1 manifest. It leaves the application, router and public build unchanged.

Alternatively, after building, run `npm pack ./local-pack/cli --ignore-scripts`. Install the resulting local tarball in the test project with `npm install -D ./sidepages-check-1.2.0.tgz` and use `sidepages-check` in npm scripts. This private test package includes the same executable and license notices. It works without Vite or a framework. Check the installed version with `sidepages-check --version`.

## Protect concrete addresses

Create a private `routes.json`. Supply paths without the Vite base. Include synthetic callback parameters and representative instances of dynamic routes. Hash fragments are only visible to the browser.

```json
{
  "staticPrefixes": ["/help/"],
  "routes": [
    { "url": "/settings", "expect": "spa", "view": { "selector": "main h1", "text": "Settings" } },
    { "url": "/callback?state=example", "expect": "spa" },
    { "url": "/help?from=app#billing", "expect": "static", "text": "Help Center", "hydrate": false },
    { "url": "/help/retired/", "expect": "404" },
    { "url": "/assets/missing.js", "expect": "404" },
    { "url": "/health.txt", "expect": "asset", "mime": "text/plain" }
  ]
}
```

Derive expected paths from the publishing inventory. Separate static pages from SPA routes in a sitemap. Include known additions independently of the generated manifest. Two builds can omit the same pages and produce no `--previous` warnings.

For static routes, `hydrate: true` requires the SidePages root followed by valid JSON props and an external module entry. Use `false` to reject that combination. Omit the field to skip this check. With both `hydrate: true` and `view`, the browser must receive the expected same-origin JS entry under base on open and reload. Missing responses, bad statuses, MIME and byte mismatches fail. A conditional 304 on reload requires a verified initial response. Verify business actions such as copying code in a separate browser test.

Run after a production build. No network requests are made by default.

```sh
npm run build
node tools/sidepages-check.mjs --routes routes.json --dist dist
```

- The checker uses the production matcher, canonical redirects and file precedence. A protected route mismatch fails the check. Reserved and delegated paths need separate upstream checks.
- For sampled pages, offline checks reject blank HTML, a static document matching the SPA fallback, and missing JS entries or linked stylesheets resolved from relative or root paths under base. Check absolute URLs against a live origin. Reuse the actual deployed build for comparison.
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

1. HTTP checks send GET and HEAD. They check statuses, media types, expected 308 destinations and query preservation. Only the predicted redirect destination is requested. The tool compares parsed HTML including body, attributes, scripts and hydration data against the build. Optional `text` checks a case-sensitive substring of normalized body text. Script payloads and titles cannot satisfy it. Same-origin JS entry files and linked stylesheets under base are checked for MIME and exact bytes. Each HTTP request has a 10 second timeout and an 8 MiB response limit.
2. `view` requires `--browser` for live checks. Each view uses a fresh Chromium context. Both a direct visit and reload must show the expected final URL, status and all declared visible elements with exact text after whitespace normalization. A shell-only HTTP check cannot confirm which SPA view rendered. Use a prepared context to reproduce a returning visitor with an old Service Worker, as in the [browser tests](../tests/check-browser.mjs).
3. Conflicts detected locally skip network requests for that row. A wrong static homepage at login often indicates an outdated Nginx fallback. Check whether the manifest specifies `__spa.html`. Exclude static pages from Workbox navigation fallbacks. Keep missing assets out of HTML rewrites.

The checks are strict. HTML or JS rewritten by a CDN may differ from your build. Inspect the source of changes before accepting a deployment. Query strings and fragments are masked in reports, but paths and source filenames can still identify private features. Browser checks execute the site's code. Use synthetic data and a trusted environment.


## Wait for business data and verify the content

```json
{
  "deployment": {
    "ignoreNonce": true,
    "ignoreMeta": ["edge-region"],
    "scriptComments": ["local edge marker"]
  },
  "routes": [
    {
      "url": "/projects",
      "expect": "spa",
      "view": {
        "ready": "main[data-loaded='true']",
        "stableMs": 300,
        "timeoutMs": 5000,
        "unobstructed": true,
        "assertions": [
          { "selector": "main h1", "text": "Projects" },
          { "selector": ".project-card h2", "text": "Alpha Lab" }
        ]
      }
    }
  ]
}
```

Use either the single selector and text or a nonempty assertions array. Every selector must match one visible element. Choose a stable detail as well as the title. Checks run repeatedly on the same page. Each visit has a separate stability window and a separate timeout after load. Both are integer milliseconds, with `100 ≤ stableMs < timeoutMs ≤ 60000`. Defaults are 300 and 5000.

Without `ready`, pending same-origin fetch and XHR requests delay success. A visible, unique `ready` marker replaces this network condition for late requests, cross-origin data or background polling. Choose a signal that only appears once the relevant data has been applied. Check the final data itself as well.

Enable `unobstructed` for targets expected inside the viewport. One of five hit-test points in each visible rectangle must reach the target or its descendants. Offscreen targets fail. The checker never scrolls or clicks. Overlays that allow pointer events through can still be missed. Optional `--screenshots ./private-results` stores failed browser views in a unique directory. Screenshots may contain sensitive data. Earlier failures skip the browser step.

## Review deployment differences

All exceptions are opt-in. `--strict` disables them. Allowed differences are listed in the row and in warnings. The browser still checks the view. Only use these controls for known transformations.

- `allowDirectory301: true` accepts a 301 for adding a trailing slash, as on GitHub Pages. GET and HEAD must agree and preserve the exact expected same-origin destination and query. The final page is still verified. This exception does not cover an `index.html` alias or a missing SPA rewrite.
- `ignoreNonce` omits the nonce attribute on script and style elements during comparison.
- `ignoreMeta` lists exact names of head metadata with only name and content attributes.
- `scriptComments` permits exactly one extra trailing block comment after the original script bytes. The suffix must be LF, `/* local edge marker */` with the configured text and spaces, then LF. No JS code changes, CSS changes or explicit asset exceptions are allowed.

Local HTML provides the resource URLs, including its document base. The checker does not traverse CSS imports, lazy chunks or third-party assets. Asset results are cached by URL and type for one run.
