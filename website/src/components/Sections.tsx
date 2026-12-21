import { ArrowUpRight, ArrowRight } from 'lucide-react'
import { Layout, Intro, More } from './Layout'
import { chapters, doc, href, repo, tag, type Locale } from '../site'
import { Demos } from './Demos'
import { posts } from '../content/posts'
import { benchmarkVersion } from '../content/results'
import { Benchmarks } from './Benchmarks'
import '../styles/sections.css'

const labels = {
  docs: [
    'Documentation',
    '文档',
    'Add your first static page, then explore routing, build-time data and page hydration.',
    '从第一个静态页开始，学习路由、构建时数据和按页水合。',
  ],
  examples: [
    'Examples',
    '使用示例',
    'Explore six working projects. Read the guide, inspect the source or run a local preview.',
    '从六个可运行的项目入手。阅读教程、查看源码，或在本地启动预览。',
  ],
  benchmarks: [
    'Benchmarks',
    '性能实测',
    `How much JavaScript reaches the browser? How long does it take to generate 10,000 pages? Explore the ${benchmarkVersion} release tests.`,
    `浏览器实际下载多少 JavaScript？生成一万页需要多久？查看 ${benchmarkVersion} 版本的实测数据。`,
  ],
  playground: [
    'Try SidePages',
    '在线体验',
    'Explore three real routes from one Vite build. Each page shows its rendering mode in the footer.',
    '一次 Vite 构建，三种真实页面。每页底部都标明了渲染方式。',
  ],
  blog: [
    'Build notes',
    '构建手记',
    'A static blog generated with getStaticPaths(). Follow the links with JavaScript switched off.',
    '用 getStaticPaths() 生成的静态博客。关闭 JavaScript 也能阅读和跳转。',
  ],
}
export type Section = keyof typeof labels
export default function SectionPage({ zh, section }: Locale & { section: Section }) {
  const title = labels[section][zh ? 1 : 0],
    copy = labels[section][zh ? 3 : 2]
  const examples = [
    [
      'react-hybrid',
      'React Router',
      zh
        ? '保留已有控制台、懒加载路由和浏览器状态，新增静态帮助页。'
        : 'Keep browser state and lazy routes in a dashboard while adding a standalone help page.',
      'react',
    ],
    [
      'vue-hybrid',
      'Vue Router',
      zh
        ? '用 Vue 单文件组件生成帮助中心，为计算器单独开启交互。'
        : 'Generate a help center with Vue single-file components and hydrate only the calculator.',
      'vue',
    ],
    [
      'static-blog',
      zh ? '纯静态博客' : 'Static blog',
      zh
        ? '一份 JSON 生成索引和三篇文章。无需 SPA 入口或客户端路由。'
        : 'Generate an index and three posts from one JSON file without a router or SPA entry.',
      'blog',
    ],
    [
      'react-mdx',
      'React + MDX',
      zh
        ? '给 MDX 首页加上共享布局，帮助页保持纯静态。'
        : 'Wrap an MDX homepage in a shared layout and keep Help static.',
      'api',
    ],
    [
      'vue-mdx',
      'Vue + MDX',
      zh
        ? '将 MDX 编译为 Vue 页面，只水合首页。'
        : 'Compile MDX into Vue pages and hydrate only the homepage.',
      'api',
    ],
    [
      'vue-entries',
      zh ? 'Vue 显式入口' : 'Vue with explicit entries',
      zh
        ? '从现有组件生成页面，分别指定 URL、布局和标题。'
        : 'Map existing components to URLs, layouts and titles.',
      'api',
    ],
  ] as const
  return (
    <Layout zh={zh} title={title} description={copy} path={section + '/'}>
      <div className="wrap">
        <Intro tag={section === 'blog' ? 'SSG · 0 B JS' : 'SidePages / ' + tag} title={title} copy={copy} />
        {section === 'docs' && (
          <div className="chapter-grid">
            {chapters.map(([id, en, cn], i) => (
              <a key={id} href={doc(zh, id)}>
                <span>{String(i + 1).padStart(2, '0')}</span>
                {zh ? cn : en}
                <ArrowRight size={17} />
              </a>
            ))}
          </div>
        )}
        {section === 'examples' && (
          <>
            {examples.map(([folder, name, text, id]) => (
              <article className="example" key={folder}>
                <div>
                  <h2>{name}</h2>
                  <p>{text}</p>
                </div>
                <div>
                  <More to={doc(zh, id)}>{id === 'api' ? 'API' : zh ? '查看教程' : 'Read guide'}</More>
                  <a href={repo + '/tree/' + tag + '/examples/' + folder}>
                    {zh ? '查看源码' : 'Source code'} <ArrowUpRight size={15} />
                  </a>
                </div>
              </article>
            ))}
            <section className="inspect method">
              <h2>{zh ? '在本地运行' : 'Run locally'}</h2>
              <p>
                {zh
                  ? '从 ' + tag + ' 源码安装依赖并构建六个示例。'
                  : 'Check out the ' + tag + ' source and build all six examples.'}
              </p>
              <pre>
                <code>
                  {'git clone --branch ' +
                    tag +
                    ' --depth 1 ' +
                    repo +
                    '.git\ncd sidepages\nnpm ci\nnpm run build:examples'}
                </code>
              </pre>
              <p>
                {zh
                  ? '选择一个预览命令，打开终端给出的地址。'
                  : 'Choose a preview command, then open the address printed in your terminal.'}
              </p>
              <ul>
                <li>
                  <b>React Router</b> · <code>npm run preview</code>
                </li>
                <li>
                  <b>Vue Router</b> · <code>npm run preview:vue</code>
                </li>
                <li>
                  <b>{zh ? '静态博客' : 'Static blog'}</b> ·{' '}
                  <code>npx vite preview examples/static-blog</code>
                </li>
                {examples.slice(3).map(([folder, name]) => (
                  <li key={folder}>
                    <b>{name}</b> · <code>npx vite preview examples/{folder}</code>
                  </li>
                ))}
              </ul>
              <p>
                {zh
                  ? '前两个示例中，访问 /dashboard，关闭脚本后阅读 /help/，再启用脚本并在 /calculator/ 调整价格。博客可以全程关闭脚本阅读。'
                  : 'In either router example, visit /dashboard, disable scripts to read /help/, then enable them to try /calculator/. Keep scripts off throughout the blog.'}
              </p>
            </section>
            <h2 className="lower">{zh ? '直接体验' : 'Try a live demo'}</h2>
            <Demos zh={zh} />
          </>
        )}
        {section === 'playground' && (
          <>
            <Demos zh={zh} heading="h2" />
            <div className="inspect">
              <h2>{zh ? '自己验证' : 'See what loads'}</h2>
              <ol>
                <li>
                  {zh
                    ? '在开发者工具的网络面板中筛选 JS，禁用缓存并刷新静态文章。应当没有应用脚本请求。'
                    : 'Filter the Network panel by JS, disable caching and reload an article. Expect no application scripts.'}
                </li>
                <li>
                  {zh
                    ? '打开计算器，对比查看源代码和调整人数后的显示值。初始报价已经写进 HTML。'
                    : 'Open the calculator. Compare View Source with the live total after changing the seat count.'}
                </li>
                <li>
                  {zh
                    ? '进入控制台切换视图，观察地址中的哈希变化。点击静态文档链接，浏览器会请求新文档。'
                    : 'Switch dashboard views and watch the URL fragment change. Follow a docs link to load a new document.'}
                </li>
              </ol>
              <More to={doc(zh, 'site')}>{zh ? '查看本站配置' : 'See this site’s configuration'}</More>
            </div>
          </>
        )}
        {section === 'blog' && (
          <>
            {posts.map((post) => (
              <a className="example" key={post.slug} href={href(zh, 'blog/' + post.slug + '/')}>
                <div>
                  <h2>{zh ? post.cn.title : post.en.title}</h2>
                  <p>{zh ? post.cn.description : post.en.description}</p>
                </div>
                <ArrowRight />
              </a>
            ))}
            <div className="lower">
              <More to={doc(zh, 'blog')}>{zh ? '搭建自己的静态博客' : 'Build your own blog'}</More>
            </div>
          </>
        )}
        {section === 'benchmarks' && <Benchmarks zh={zh} />}
      </div>
    </Layout>
  )
}
