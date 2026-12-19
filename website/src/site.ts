import { version } from '../package.json'

export { version }
export const tag = 'v' + version
export const repo = 'https://github.com/jayzoou/sidepages'
export const release = repo + '/releases/tag/' + tag
export const npm = 'https://www.npmjs.com/package/sidepages/v/' + version
export const base = import.meta.env.BASE_URL
export const href = (zh: boolean, path = '') => base + (zh ? 'zh/' : '') + path
export const appURL = (zh: boolean, page = 'dashboard') => base + 'demo/app/#/' + (zh ? 'zh/' : '') + page
export const language = (zh: boolean) => (zh ? 'zh-CN' : 'en')

export type Locale = { zh: boolean }
export const chapters = [
  ['getting-started', 'Quick start', '快速开始'],
  ['choosing', 'When to use SidePages', '如何选型'],
  ['react', 'React', 'React'],
  ['vue', 'Vue', 'Vue'],
  ['configuration', 'Configuration', '配置'],
  ['routing', 'Routing & SPA', '路由与 SPA'],
  ['data', 'Build-time data', '构建时数据'],
  ['blog', 'Static blog', '静态博客'],
  ['hydration', 'Page hydration', '按页水合'],
  ['deployment', 'Deployment', '部署'],
  ['api', 'API reference', 'API 参考'],
  ['migration', 'Migration', '迁移指南'],
  ['site', 'Inside this site', '本站如何构建'],
  ['troubleshooting', 'Troubleshooting', '常见问题'],
] as const
export type Chapter = (typeof chapters)[number][0]
export const chapterTitle = (zh: boolean, slug: string) => chapters.find((c) => c[0] === slug)![zh ? 2 : 1]
export const doc = (zh: boolean, slug: Chapter) => href(zh, 'docs/' + slug + '/')
