import { parseArgs } from 'node:util'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { checkRoutes } from './check/index.mjs'

const usage = `node sidepages-check.mjs --routes routes.json [--dist dist] [--previous old/sidepages.json]
  [--sources pages.json] [--origin https://staging.example.org] [--browser] [--json]

Routes use paths without Vite base. Only --origin enables network checks.
{"routes":[{"url":"/login","expect":"spa"},{"url":"/help/","expect":"static","text":"Help"}]}`

function read(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    throw Error('Cannot read JSON input ' + file)
  }
}

function print(report) {
  for (const warning of report.warnings) console.log('WARN', JSON.stringify(warning))
  for (const row of report.results) {
    const { kind, rule, file, source } = row.prediction
    const path = row.redirect ? row.path + ' → 308 ' + row.redirect : row.path
    const level = row.browser
      ? 'browser'
      : !row.responses.length
        ? 'local'
        : kind === 'spa'
          ? 'HTTP shell only'
          : 'HTTP'
    const parts = [
      row.issues.length ? 'FAIL' : 'PASS',
      '#' + row.index,
      '[' + level + ']',
      row.url.includes('#') || row.url.split('#')[0] !== row.path ? row.url + ' →' : '',
      path,
      kind,
      rule !== kind ? '(' + rule + ')' : '',
      file ?? '',
      source ?? '',
    ]
    console.log(parts.filter(Boolean).join(' '))
    for (const res of row.responses)
      console.log(' ', res.method, res.path, res.status ?? '-', res.location ?? res.mime ?? '')
    for (const entry of row.entries)
      console.log('  script', entry.path, entry.responses.map((r) => r.method + ' ' + r.status).join(', '))
    for (const view of row.browser ?? [])
      console.log(
        ' ',
        view.action,
        view.status ?? '-',
        view.worker ? '(Service Worker)' : '',
        view.matchesView ? 'view matched' : 'view not confirmed',
      )
    for (const issue of row.issues) console.log(' ', issue)
  }
  console.log(
    report.mode,
    report.results.length,
    'checked,',
    report.results.filter((r) => r.issues.length).length,
    'failed,',
    report.warnings.length,
    'warnings',
  )
}

async function run() {
  const string = { type: 'string' },
    flag = { type: 'boolean' }
  const { values } = parseArgs({
    options: {
      routes: string,
      dist: string,
      previous: string,
      sources: string,
      origin: string,
      browser: flag,
      json: flag,
      help: flag,
    },
  })
  if (values.help) return console.log(usage)
  if (!values.routes) throw Error(usage)
  const config = read(values.routes)
  let browser
  try {
    if (values.browser && values.origin) {
      const local = createRequire(resolve('package.json'))
      browser = await local('playwright-core').chromium.launch()
    }
    const report = await checkRoutes({
      dist: values.dist ?? 'dist',
      config,
      previous: values.previous !== undefined ? read(values.previous) : undefined,
      sources: values.sources !== undefined ? read(values.sources) : undefined,
      origin: values.origin,
      browser: browser ?? values.browser,
    })
    if (values.json) console.log(JSON.stringify(report, null, 2))
    else print(report)
    if (!report.ok) process.exitCode = 1
  } finally {
    await browser?.close()
  }
}

run().catch((error) => {
  console.error('SidePages check:', error.message)
  process.exitCode = 2
})
