import { ArrowRight, ArrowUpRight, Layers, Braces, Gauge, Terminal, FileCode2 } from 'lucide-react'
import { doc, href, release, tag, type Locale } from '../site'
import { Layout, More } from './Layout'
import { Demos } from './Demos'
import { Stack } from './Stack'
import { median, maxTime, blogDelta, benchmarkVersion } from '../content/results'
import '../styles/home.css'

export default function Home({ zh }: Locale) {
  const copy = zh
    ? '适用于 React 和 Vue 的 Vite 插件。保留原有路由，静态页默认不加载应用 JS，交互按页开启。'
    : 'A Vite plugin for React and Vue. Keep your router and ship static HTML with zero application JS by default. Hydrate only the pages that need it.'
  const metrics = [
    {
      Icon: Braces,
      value: '0 B',
      name: zh ? '静态页应用 JS' : 'Application JS',
      detail: zh ? '默认配置' : 'on static pages by default',
      url: doc(zh, 'hydration'),
    },
    {
      Icon: Gauge,
      value: Math.max(...blogDelta) + ' B',
      name: zh ? 'SPA 首屏 JS 增量' : 'Extra SPA JS',
      detail: zh ? '静态博客示例实测' : 'in our static blog tests',
      url: href(zh, 'benchmarks/'),
    },
    {
      Icon: Layers,
      value: zh ? '1 次' : '1',
      name: zh ? 'Vite 构建' : 'Vite build',
      detail: zh ? '共用一份 dist/' : 'one dist/ for app and pages',
      url: doc(zh, 'site'),
    },
  ]
  return (
    <Layout
      zh={zh}
      path=""
      title={zh ? '为现有 Vite SPA 添加静态页面' : 'Static pages for your existing Vite SPA'}
      description={copy}
    >
      <div className="wrap">
        <section className="hero">
          <div className="hero-copy">
            <a className="version" href={release}>
              <i /> {tag} <span>{zh ? '正式构建' : 'Release build'}</span>
              <ArrowUpRight size={14} />
            </a>
            <h1>
              {zh ? '保留现有 SPA。' : 'Keep your SPA.'}
              <br />
              <em>{zh ? '按需添加静态页。' : 'Add static pages.'}</em>
            </h1>
            <p>{copy}</p>
            <div className="actions">
              <a className="button" href={doc(zh, 'getting-started')}>
                {zh ? '快速开始' : 'Get started'}
                <ArrowRight size={18} />
              </a>
              <div className="command">
                <Terminal size={17} />
                <code>npm install -D sidepages</code>
              </div>
            </div>
          </div>
          <Stack zh={zh} />
        </section>
        <div className="metrics">
          {metrics.map(({ Icon, value, name, detail, url }) => (
            <a key={name} href={url}>
              <Icon strokeWidth={1.65} />
              <strong>{value}</strong>
              <div>
                {name}
                <small>{detail}</small>
              </div>
            </a>
          ))}
        </div>
        <section className="steps">
          <div>
            <div className="eyebrow">{zh ? '工作方式' : 'How it works'}</div>
            <h2>{zh ? '两步添加帮助页。' : 'Add a help page in two steps.'}</h2>
            <p>
              {zh ? (
                <>
                  在框架插件后加入 <code>pages()</code>，再创建帮助页。<code>vite build</code> 会为{' '}
                  <code>/help/</code> 生成 <code>dist/help/index.html</code>，无需部署 SSR 服务。
                </>
              ) : (
                <>
                  Register <code>pages()</code> after your framework plugin and create the page. Run{' '}
                  <code>vite build</code> to generate <code>dist/help/index.html</code> for{' '}
                  <code>/help/</code>. No SSR server required.
                </>
              )}
            </p>
            <div className="learn">
              <More to={doc(zh, 'react')}>React</More>
              <More to={doc(zh, 'vue')}>Vue</More>
              <More to={doc(zh, 'api')}>API</More>
            </div>
          </div>
          <div className="sample">
            <div className="filename">
              <FileCode2 size={16} /> vite.config.ts
              <div role="radiogroup" aria-label={zh ? '示例框架' : 'Example framework'}>
                <label>
                  <input type="radio" name="framework" value="react" defaultChecked />
                  React
                </label>
                <label>
                  <input type="radio" name="framework" value="vue" />
                  Vue
                </label>
              </div>
            </div>
            {(['react', 'vue'] as const).map((framework) => (
              <div key={framework} className={'sample-' + framework}>
                <pre>
                  <code>
                    <b>import</b> {framework} <b>from</b> <i>'@vitejs/plugin-{framework}'</i>
                    {'\n'}
                    <b>import</b> pages <b>from</b> <i>'sidepages/{framework}'</i>
                    {'\n\n'}
                    <b>export default</b> {'{\n  '}plugins: [{framework}(), <i>pages()</i>],{'\n}'}
                  </code>
                </pre>
                <div className="filename">
                  <FileCode2 size={16} /> src/static-pages/help.{framework === 'react' ? 'tsx' : 'vue'}
                </div>
                <pre>
                  <code>
                    {framework === 'react' ? (
                      <>
                        <b>export default function</b> Help() {'{\n  '}
                        <b>return</b>{' '}
                      </>
                    ) : (
                      <b>{'<template>\n  '}</b>
                    )}
                    <i>&lt;h1&gt;{zh ? '帮助中心' : 'Help Center'}&lt;/h1&gt;</i>
                    {framework === 'react' ? '\n}' : <b>{'\n</template>'}</b>}
                  </code>
                </pre>
              </div>
            ))}
          </div>
        </section>
        <section className="feature">
          <div className="section-head">
            <div>
              <div className="eyebrow">{zh ? '在线演示' : 'Live demos'}</div>
              <h2>{zh ? '一个项目，三种体验。' : 'One project. Three experiences.'}</h2>
            </div>
            <More to={href(zh, 'playground/')}>{zh ? '进入体验区' : 'Open playground'}</More>
          </div>
          <Demos zh={zh} />
        </section>
        <section className="proof">
          <div className="eyebrow">{zh ? '构建实测' : 'Build benchmark'}</div>
          <h2>{zh ? '一个模板，生成 10,000 篇文章。' : 'One template. 10,000 pages.'}</h2>
          <p>
            {zh
              ? `SidePages ${benchmarkVersion} 在 Apple M5 Pro 上五轮冷构建的中位数。`
              : `SidePages ${benchmarkVersion} on Apple M5 Pro, median of five cold builds.`}
          </p>
          {['react', 'vue'].map((fw, i) => {
            const ms = median(fw, 10000)
            return (
              <div key={fw} className="proof-bar">
                <b>{i ? 'Vue' : 'React'}</b>
                <div>
                  <span style={{ width: (ms / maxTime) * 100 + '%' }} />
                </div>
                <strong>{(ms / 1000).toFixed(2)} s</strong>
              </div>
            )
          })}
          <More to={href(zh, 'benchmarks/')}>{zh ? '查看数据与测试方法' : 'Explore the benchmarks'}</More>
        </section>
        <div className="built">
          <p>
            {zh
              ? '本页由 SidePages 生成，关闭 JavaScript 仍可阅读。'
              : 'This page is built with SidePages. Try it with JavaScript off.'}
          </p>
          <More to={doc(zh, 'site')}>{zh ? '查看本站配置' : 'See the configuration'}</More>
        </div>
      </div>
    </Layout>
  )
}
