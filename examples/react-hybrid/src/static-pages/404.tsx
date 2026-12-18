import '../site.css'

export default function Missing() {
  return (
    <main>
      <title>页面不存在</title>
      <small>404</small>
      <h1>页面不存在</h1>
      <a href={import.meta.env.BASE_URL + 'help/'}>查看帮助文档</a>
    </main>
  )
}
