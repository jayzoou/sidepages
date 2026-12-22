import { test } from 'node:test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { spawn, execFileSync } from 'node:child_process'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { setTimeout as delay } from 'node:timers/promises'
import { join } from 'node:path'
import { fixture, framework } from './fixture.mjs'
import { checkHost } from './check-host.mjs'
import { deploymentCases, replay } from './replay.mjs'

// Nginx itself interprets NGINX as a list of inherited socket descriptors.
const { NGINX: nginx = 'nginx', ...env } = process.env
for (const spec of deploymentCases().filter((s) => s.name === 'A' || s.name === 'B')) {
  test('Nginx ' + framework + ' ' + spec.name, async (t) => {
    const site = await fixture(t, spec.files, spec.options)
    await site.build()
    const manifest = JSON.parse(await site.read('sidepages.json'))
    const reserve = createServer()
    reserve.listen(0, '127.0.0.1')
    await once(reserve, 'listening')
    const { port } = reserve.address()
    reserve.close()
    await once(reserve, 'close')
    const origin = 'http://127.0.0.1:' + port
    const conf = (await readFile('examples/nginx/hybrid.conf', 'utf8'))
      .replace('127.0.0.1:8080', '127.0.0.1:' + port)
      .replace('/srv/sidepages', '"' + join(site.root, 'dist') + '"')
      .replace('try_files /index.html', 'try_files /' + manifest.spa.fallback)
    await mkdir(join(site.root, 'logs'))
    await writeFile(
      join(site.root, 'nginx.conf'),
      `daemon off;
master_process off;
pid logs/nginx.pid;
error_log stderr;
events {}
http {
  access_log off;
  client_body_temp_path logs/body;
  proxy_temp_path logs/proxy;
  fastcgi_temp_path logs/fastcgi;
  uwsgi_temp_path logs/uwsgi;
  scgi_temp_path logs/scgi;
  types {text/html html; text/css css; text/javascript js; image/svg+xml svg;}
  ${conf}
}`,
    )
    const args = ['-e', 'stderr', '-p', site.root + '/', '-c', join(site.root, 'nginx.conf')]
    execFileSync(nginx, ['-t', ...args], { env })
    const proc = spawn(nginx, args, { stdio: 'inherit', env })
    const done = once(proc, 'exit')
    try {
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(origin + '/sidepages.json')
          await r.arrayBuffer()
          break
        } catch (e) {
          if (i === 99 || proc.exitCode !== null) throw e
          await delay(20)
        }
      }
      await replay(spec, origin, {}, (row) => console.log(JSON.stringify(row)))
      await checkHost(site, origin)
    } finally {
      proc.kill('SIGTERM')
      await done
    }
  })
}
