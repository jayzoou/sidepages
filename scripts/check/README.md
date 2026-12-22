# sidepages-check

Verify protected routes in a SidePages v1 build and compare it with a trusted deployment. The standalone CLI runs on Node.js 22.12+ independently of Vite, React and Vue. Download it from the matching GitHub Release. The local npm package remains private.

```sh
sidepages-check --routes routes.json --dist dist
sidepages-check --routes routes.json --dist dist --origin https://staging.example.org --browser --json
```

```json
{
  "routes": [
    {
      "url": "/projects",
      "expect": "spa",
      "view": {
        "ready": "main[data-ready]",
        "assertions": [
          { "selector": "h1", "text": "Projects" },
          { "selector": ".project-name", "text": "Example" }
        ]
      }
    },
    { "url": "/help/", "expect": "static", "text": "Help", "hydrate": false }
  ]
}
```

Offline checks verify local entry files and stylesheets without contacting the deployment. On static pages, set `hydrate` to `true` to require SidePages markup, props and the module entry, or `false` to reject that combination. With `hydrate: true` and a `view`, Chromium must load the verified entry on both visits. Use a browser interaction test for business actions. Supply expected paths from your content inventory so a build missing new pages can fail. HTTP checks also compare same-origin entry scripts and stylesheets. For live rules with a view, install `playwright-core` in the current project and its matching Chromium executable. The browser executes the site's scripts. Only test trusted origins. Screenshots are optional and can contain sensitive data.

Exit codes are 0 for success, 1 for failed checks and 2 for invalid inputs or setup errors. Run `sidepages-check --help` for flags. See `docs/check-routes.md` in the matching source checkout for the deployment policy, stability and obstruction controls.
