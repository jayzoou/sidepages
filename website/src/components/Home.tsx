import { ArrowRight, ArrowUpRight, Box, Braces, Package, Terminal, FileCode2 } from 'lucide-react'
import { doc, href, release, tag, version, type Locale } from '../site'
import { Layout, More } from './Layout'
import { Demos } from './Demos'
import { Stack } from './Stack'
import { median, maxTime, packageSize, dependencyCount } from '../content/results'
import '../styles/home.css'

export default function Home({ zh }: Locale) {
  const copy = zh
    ? '为现有 React 或 Vue 应用添加静态页面。保留原有路由和构建流程，静态页默认零应用 JavaScript。'
    : 'Generate static pages alongside your React or Vue app. Keep your router and build workflow. Zero application JavaScript by default.'
  const metrics = [
    {
      Icon: Braces,
      value: '0 B',
      name: zh ? '默认应用 JS' : 'Application JS',
      detail: zh ? '默认静态页面' : 'on static pages by default',
    },
    {
      Icon: Package,
      value: packageSize + ' KiB',
      name: zh ? 'npm 安装包' : 'npm package',
      detail: zh ? version + ' 压缩体积' : 'compressed tarball',
    },
    {
      Icon: Box,
      value: String(dependencyCount),
      name: zh ? '直接生产依赖' : 'Direct dependency',
      detail: zh ? '只依赖 parse5' : 'just parse5',
    },
  ]
  return (
    <Layout
      zh={zh}
      path=""
      title={zh ? '为现有 SPA 添加静态页面' : 'Static pages for your existing SPA'}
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
              {zh ? '保留你的 SPA。' : 'Keep your SPA.'}
              <br />
              <em>{zh ? '轻松添加静态页。' : 'Add static pages.'}</em>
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
          {metrics.map(({ Icon, value, name, detail }) => (
            <a key={name} href={href(zh, 'benchmarks/')}>
              <Icon strokeWidth={1.65} />
              <strong>{value}</strong>
              <div>
                {name}
                <small>{detail}</small>
              </div>
            </a>
          ))}
        </div>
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
        <section className="steps">
          <div>
            <div className="eyebrow">{zh ? '工作方式' : 'How it works'}</div>
            <h2>{zh ? '两处改动，新增一个页面。' : 'Two small changes.'}</h2>
            <p>
              {zh
                ? '安装插件后，在 Vite 配置中加入 pages()，再创建帮助页。一次构建，原应用与新页面都在 dist/。'
                : 'Install the plugin, register pages() in Vite and create a help page. One build puts your app and the new HTML in dist/.'}
            </p>
            <div className="learn">
              <More to={doc(zh, 'react')}>React</More>
              <More to={doc(zh, 'vue')}>Vue</More>
            </div>
          </div>
          <div className="sample">
            <div>
              <FileCode2 size={16} /> vite.config.ts
            </div>
            <pre>
              <code>
                <b>import</b> react <b>from</b> <i>'@vitejs/plugin-react'</i>
                {'\n'}
                <b>import</b> pages <b>from</b> <i>'sidepages/react'</i>
                {'\n\n'}
                <b>export default</b> {'{\n  '}plugins: [react(), <i>pages()</i>]{'\n}'}
              </code>
            </pre>
            <div>
              <FileCode2 size={16} /> src/static-pages/help.tsx
            </div>
            <pre>
              <code>
                <b>export default</b> () =&gt; <i>&lt;h1&gt;Help&lt;/h1&gt;</i>
              </code>
            </pre>
          </div>
        </section>
        <section className="proof">
          <div className="eyebrow">{zh ? '构建实测' : 'Build benchmark'}</div>
          <h2>{zh ? '一个模板，生成 10,000 篇文章。' : 'One template. 10,000 pages.'}</h2>
          <p>
            {zh
              ? `SidePages ${version} 在 Apple M5 Pro 上五轮冷构建的中位数。`
              : `SidePages ${version} on Apple M5 Pro, median of five cold builds.`}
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
