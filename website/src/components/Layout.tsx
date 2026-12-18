import type { ReactNode } from 'react'
import { ArrowUpRight, Globe2, Menu, X, Github, ArrowRight, Layers } from 'lucide-react'
import { appURL, base, doc, href, language, npm, release, repo, version, type Locale } from '../site'
import '../styles/base.css'

const nav = [
  ['docs/', 'Docs', '文档'],
  ['examples/', 'Examples', '示例'],
  ['benchmarks/', 'Benchmarks', '性能'],
  ['playground/', 'Playground', '在线体验'],
] as const

function Brand({ zh }: Locale) {
  return (
    <a href={href(zh)} className="brand">
      <img width="31" height="31" src={base + 'mark.svg'} alt="" />
      SidePages
    </a>
  )
}

type Props = Locale & {
  path: string
  title: string
  description: string
  children: ReactNode
  mode?: 'spa' | 'hydrated' | 'error'
  appPage?: string
}
export function Layout({ zh, path, title, description, children, mode, appPage }: Props) {
  const current = mode === 'spa' ? 'playground/' : path
  const items = nav.map(([slug, en, cn]) => (
    <a key={slug} href={href(zh, slug)} aria-current={current.startsWith(slug) ? 'location' : undefined}>
      {zh ? cn : en}
    </a>
  ))
  const gh = (
    <a href={repo} className="github" aria-label="GitHub">
      <Github size={19} strokeWidth={2.1} />
      <span>GitHub</span>
      <ArrowUpRight size={15} />
    </a>
  )
  const state =
    mode === 'spa'
      ? 'SPA · React Router'
      : mode === 'hydrated'
        ? zh
          ? '按页水合'
          : 'Hydrated page'
        : zh
          ? '静态 HTML · 0 B 应用 JS'
          : 'Static HTML · 0 B application JS'
  return (
    <div className="site" lang={language(zh)}>
      {mode !== 'spa' && <title>{title + ' · SidePages'}</title>}
      <meta name="description" content={description} />
      <link rel="icon" href={base + 'mark.svg'} />
      <a
        className="skip"
        href="#content"
        onClick={
          mode === 'spa'
            ? (event) => {
                event.preventDefault()
                document.getElementById('content')?.focus()
              }
            : undefined
        }
      >
        {zh ? '跳至正文' : 'Skip to content'}
      </a>
      <header className="top">
        <div className="wrap topbar">
          <Brand zh={zh} />
          <nav className="wide-nav" aria-label={zh ? '主导航' : 'Main'}>
            {items}
          </nav>
          <div className="tools">
            <a
              data-lang=""
              className="language"
              lang={language(!zh)}
              hrefLang={language(!zh)}
              href={mode === 'spa' ? appURL(!zh, appPage) : href(!zh, path)}
            >
              <Globe2 size={17} />
              {zh ? 'English' : '中文'}
            </a>
            {gh}
            <details className="mobile">
              <summary aria-label={zh ? '菜单' : 'Menu'}>
                <Menu size={22} />
                <X size={22} />
              </summary>
              <nav>
                {items}
                {gh}
              </nav>
            </details>
          </div>
        </div>
      </header>
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <footer className="footer">
        <div className="wrap footer-row">
          <div>
            <Brand zh={zh} />
            <p>{zh ? '用 SidePages ' + version + ' 构建' : 'Built with SidePages ' + version}</p>
          </div>
          <div>
            <a href={doc(zh, 'getting-started')}>{zh ? '快速开始' : 'Quick start'}</a>
            <a href={doc(zh, 'api')}>API</a>
            <a href={release}>{zh ? '更新记录' : 'Changelog'}</a>
            <a href={npm}>npm</a>
            <a href={repo}>GitHub</a>
          </div>
        </div>
        <div className="wrap footer-base">
          <span data-mode={mode || 'static'}>
            <Layers size={14} />
            {state}
          </span>
          <a href={repo + '/blob/main/LICENSE'}>MIT License</a>
        </div>
      </footer>
    </div>
  )
}
export function Intro({ tag, title, copy }: { tag: string; title: string; copy: string }) {
  return (
    <div className="intro">
      <div className="eyebrow">{tag}</div>
      <h1>{title}</h1>
      <p>{copy}</p>
    </div>
  )
}
export function More({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a className="more" href={to}>
      {children} <ArrowRight size={17} />
    </a>
  )
}
