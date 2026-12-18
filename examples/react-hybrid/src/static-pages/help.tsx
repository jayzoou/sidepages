import '../site.css'

export default function Help() {
  return (
    <main>
      <title>帮助文档 · SidePages</title>
      <meta name="description" content="查看计数器帮助和导航说明" />
      <small>SIDEPAGES / HTML</small>
      <h1>帮助文档</h1>
      <details>
        <summary>计数保存在什么地方？</summary>
        <p>计数保存在当前浏览器的本地存储中。这个帮助页只使用 HTML 和 CSS。</p>
      </details>
      <nav>
        <a href={import.meta.env.BASE_URL + 'calculator/'}>费用计算器</a>
        <a href={import.meta.env.BASE_URL + 'dashboard'}>返回控制台</a>
      </nav>
    </main>
  )
}
