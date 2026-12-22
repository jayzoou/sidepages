import { parseArgs } from 'node:util'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, basename } from 'node:path'
import { checkRoutes } from './check/index.mjs'

import pkg from '../package.json' with { type: 'json' }

const usage = `sidepages-check --routes routes.json [--dist dist] [--previous old/sidepages.json]
  [--sources pages.json] [--origin https://staging.example.org] [--browser] [--strict] [--json]\n  [--screenshots private-directory] [--version] [--help]

Routes use paths without Vite base. Only --origin enables network checks.
{"routes":[{"url":"/login","expect":"spa"},{"url":"/help/","expect":"static","text":"Help"}]}`

function screenshots(dir) {
  let folder
  return async (page, index, action) => {
    if (!folder) {
      await mkdir(dir, { recursive: true })
      folder = await mkdtemp(resolve(dir, 'sidepages-'))
    }
    const name = index + '-' + action + '.png'
    await writeFile(resolve(folder, name), await page.screenshot({ timeout: 5000 }), {
      flag: 'wx',
      mode: 0o600,
    })
    return basename(folder) + '/' + name
  }
}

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
    const redirectStatus = row.responses[0]?.status === 301 ? 301 : 308
    const path = row.redirect ? row.path + ' → ' + redirectStatus + ' ' + row.redirect : row.path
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
    for (const css of row.styles)
      console.log('  stylesheet', css.path, css.responses.map((r) => r.method + ' ' + r.status).join(', '))
    for (const view of row.browser ?? [])
      console.log(
        ' ',
        view.action,
        view.status ?? '-',
        view.worker ? '(Service Worker)' : '',
        view.matchesView ? 'view matched' : 'view not confirmed',
        view.screenshot ?? '',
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
      version: flag,
      strict: flag,
      screenshots: string,
    },
  })
  if (values.version) return console.log(pkg.version)
  if (values.screenshots !== undefined && (!values.browser || !values.origin || !values.screenshots.trim()))
    throw Error('--screenshots requires a private directory, --browser and --origin')
  if (values.help) return console.log(usage)
  if (!values.routes) throw Error(usage)
  const config = read(values.routes)
  let browser
  try {
    if (values.browser && values.origin) {
      const local = createRequire(resolve('package.json'))
      let chromium
      try {
        chromium = local('playwright-core').chromium
      } catch {
        throw Error('Install playwright-core in the current project to use --browser')
      }
      try {
        browser = await chromium.launch()
      } catch {
        throw Error(
          'Cannot launch Chromium. Check the environment and run npx playwright-core install chromium',
        )
      }
    }
    const report = await checkRoutes({
      dist: values.dist ?? 'dist',
      config,
      strict: values.strict,
      screenshot: values.screenshots && screenshots(values.screenshots),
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
