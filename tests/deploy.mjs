import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { build } from 'vite'
import { test } from 'node:test'
import { mkdir, cp, readFile, writeFile } from 'node:fs/promises'
import { appendFileSync, existsSync } from 'node:fs'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { apacheRules } from 'sidepages/deploy'
import { fixture, framework } from './fixture.mjs'
import { checkHost } from './check-host.mjs'
import { deploymentCases, replay } from './replay.mjs'

const httpd = process.env.HTTPD ?? (process.platform === 'darwin' ? '/usr/sbin/httpd' : '/usr/sbin/apache2')
const modules =
  process.env.HTTPD_MODULES ??
  (process.platform === 'darwin' ? '/usr/libexec/apache2' : '/usr/lib/apache2/modules')
const builtin = execFileSync(httpd, ['-l'], { encoding: 'utf8' })
const mime =
  process.env.HTTPD_MIME ?? (process.platform === 'darwin' ? '/etc/apache2/mime.types' : '/etc/mime.types')
const log = 'docs/results/apache-' + framework + '-' + Date.now() + '.jsonl'
console.log(log)
await mkdir('docs/results', { recursive: true })
async function serve(root, base) {
  const temp = createServer()
  temp.listen(0, '127.0.0.1')
  await once(temp, 'listening')
  const { port } = temp.address()
  temp.close()
  await once(temp, 'close')
  const origin = 'http://127.0.0.1:' + port
  const www = join(root, 'htdocs')
  const location = join(www, base)
  await mkdir(location, { recursive: true })
  await cp(join(root, 'dist'), location, { recursive: true })
  const manifest = JSON.parse(await readFile(join(location, 'sidepages.json'), 'utf8'))
  await writeFile(join(location, '.htaccess'), apacheRules(manifest), { flag: 'wx' })
  const config = join(root, 'httpd.conf')
  const lines = ['mpm_event', 'unixd', 'authz_core', 'dir', 'mime', 'rewrite']
    .filter(
      (name) =>
        !builtin.includes('mod_' + name + '.c') && !(name === 'mpm_event' && builtin.includes('mpm_')),
    )
    .map((name) => 'LoadModule ' + name + '_module "' + join(modules, 'mod_' + name + '.so') + '"')
  await writeFile(
    config,
    [
      'ServerRoot "' + root + '"',
      'ServerName 127.0.0.1',
      'Listen 127.0.0.1:' + port,
      ...lines,
      'PidFile "' + join(root, 'server.pid') + '"',
      'ErrorLog "' + join(root, 'error.log') + '"',
      'TypesConfig "' + mime + '"',
      'DocumentRoot "' + www + '"',
      '<Directory "' + www + '">',
      'Options FollowSymLinks',
      'AllowOverride All',
      'Require all granted',
      '</Directory>',
      '<Files ".htaccess">',
      'Require all denied',
      '</Files>',
    ].join('\n') + '\n',
  )
  execFileSync(httpd, ['-t', '-f', config])
  const child = spawn(httpd, ['-X', '-f', config], { stdio: ['ignore', 'ignore', 'inherit'] })
  const exit = once(child, 'exit')
  const close = async () => {
    child.kill('SIGTERM')
    await exit
  }
  try {
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null) break
      try {
        const res = await fetch(origin + base + 'sidepages.json')
        if (res.ok) return { origin, close }
        throw Error('Apache status ' + res.status)
      } catch (e) {
        if (e.cause?.code !== 'ECONNREFUSED') throw e
      }
      await delay(30)
    }
    throw Error('Apache failed to start')
  } catch (e) {
    await close()
    throw e
  }
}
for (const spec of deploymentCases())
  test('Apache ' + framework + ' ' + spec.name, async (t) => {
    const site = await fixture(t, spec.files, spec.options, spec.base)
    await site.build()
    try {
      const server = await serve(site.root, spec.base)
      try {
        await replay(spec, server.origin, {}, (row) => appendFileSync(log, JSON.stringify(row) + '\n'))
        await checkHost(site, server.origin)
      } finally {
        await server.close()
      }
    } catch (error) {
      if (existsSync(join(site.root, 'error.log')))
        t.diagnostic((await readFile(join(site.root, 'error.log'), 'utf8')).slice(-600))
      throw error
    }
  })

test('Apache serves Router, interactive calculator and static article on a nested base', async (t) => {
  const { root } = await fixture(t, {})
  const base = '/site/'
  await build({
    root: join(process.cwd(), 'examples', framework + '-hybrid'),
    base,
    logLevel: 'silent',
    build: { outDir: join(root, 'dist') },
  })
  const server = await serve(root, base)
  t.after(() => server.close())
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (['warning', 'error'].includes(m.type())) errors.push(m.text())
  })
  await page.goto(server.origin + base + 'dashboard?tab=2')
  await page.getByText('计数 0').click()
  await page.reload()
  await page.getByText('计数 1').waitFor()
  await page.getByText('应用设置').click()
  await page.getByText('返回控制台').click()
  await page.getByText('帮助文档').click()
  await page.getByText('费用计算器').click()
  await page.getByText('增加一人').click()
  await page.getByText('4 人 · 每月 ¥80').waitFor()
  const reader = await browser.newPage()
  const scripts = []
  reader.on('request', (r) => {
    if (r.resourceType() === 'script') scripts.push(r.url())
  })
  await reader.goto(server.origin + base + 'help/')
  assert.equal(await reader.title(), '帮助文档 · SidePages')
  assert.deepEqual(scripts, [])
  assert.deepEqual(errors, [])
})
