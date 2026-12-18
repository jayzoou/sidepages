import { Layout } from '../components/Layout'
import { href } from '../site'
export default function Missing() {
  return (
    <Layout
      zh={false}
      path=""
      mode="error"
      title="Page not found"
      description="This page could not be found."
    >
      <div className="wrap intro">
        <div className="eyebrow">404</div>
        <h1>Page not found</h1>
        <p lang="zh-CN">找不到这个页面。</p>
        <p>
          <a href={href(false)}>Back to home</a> ·{' '}
          <a href={href(true)} lang="zh-CN">
            返回中文首页
          </a>
        </p>
      </div>
    </Layout>
  )
}
