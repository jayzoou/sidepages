import { help, home, spa } from './fixture.mjs'
const scopes = { staticScopes: ['/help/'] }
export const matrix = [
  [
    'A',
    { ...spa, ...help },
    scopes,
    '/',
    [
      ['R01', '/', 200, '<title>SPA'],
      ['R02', '/dashboard?tab=2', 200, '<title>SPA'],
      ['R03', '/help/', 200, '<title>Help'],
      ['R04', '/help?x=1', 308, '/help/?x=1'],
      ['R05', '/help/missing/', 404, 'Custom missing'],
      ['R06', '/assets/missing.js', 404, ''],
      ['index', '/help/index.html', 308, '/help/'],
      ['api', '/api/me', 404, ''],
    ],
  ],
  [
    'B',
    { ...spa, ...help, ...home },
    scopes,
    '/',
    [
      ['R07', '/', 200, '<h1>Home'],
      ['R08', '/login', 200, '<title>SPA'],
    ],
  ],
  [
    'C',
    { ...spa, ...home },
    { spa: { scope: '/app/' } },
    '/',
    [
      ['R09', '/app/settings', 200, '<title>SPA'],
      ['R10', '/apple/', 404, ''],
      ['scope', '/app', 308, '/app/'],
    ],
  ],
  [
    'D',
    home,
    { mode: 'static' },
    '/',
    [
      ['R11', '/unknown/', 404, ''],
      ['root', '/', 200, '<h1>Home'],
    ],
  ],
  [
    'sub',
    { ...spa, ...help },
    scopes,
    '/site/',
    [
      ['R12', '/site/help/', 200, '<title>Help'],
      ['sub', '/site/dashboard', 200, '<title>SPA'],
      ['sub redirect', '/site/help?x=1', 308, '/site/help/?x=1'],
    ],
  ],
]
