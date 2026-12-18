import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter, Link, useLocation } from 'react-router-dom'
import { Layout, Intro, More } from '../components/Layout'
import { doc } from '../site'
import '../styles/demo.css'

const key = 'sidepages-demo-count'
function Dashboard() {
  const { pathname } = useLocation()
  const zh = pathname.startsWith('/zh/')
  const settings = pathname.endsWith('/settings')
  const prefix = zh ? '/zh' : ''
  const [count, update] = useState(() => {
    try {
      return Number(localStorage.getItem(key)) || 0
    } catch {
      return 0
    }
  })
  function save(n: number) {
    update(n)
    try {
      localStorage.setItem(key, String(n))
    } catch {
      /* Private browsing can disable storage. */
    }
  }
  const title = zh ? '项目控制台' : 'App dashboard'
  useEffect(() => {
    document.documentElement.lang = zh ? 'zh-CN' : 'en'
    document.title = title + ' · SidePages'
  }, [title, zh])
  const copy = zh
    ? '这是一个正在运行的 React Router 应用。增加计数后切换到设置，再返回控制台或刷新页面。'
    : 'A live React Router app. Increment the counter, switch to Settings and come back, or refresh the page.'
  return (
    <Layout
      title={title}
      path="demo/app/"
      mode="spa"
      appPage={settings ? 'settings' : 'dashboard'}
      zh={zh}
      description={copy}
    >
      <div className="wrap">
        <Intro title={title} copy={copy} tag="React Router · SPA" />
        <section className="panel dashboard">
          <nav aria-label={zh ? '演示路由' : 'Demo views'}>
            <Link aria-current={!settings ? 'page' : undefined} to={prefix + '/dashboard'}>
              {zh ? '控制台' : 'Dashboard'}
            </Link>
            <Link aria-current={settings ? 'page' : undefined} to={prefix + '/settings'}>
              {zh ? '设置' : 'Settings'}
            </Link>
          </nav>
          <div>
            <h2>{settings ? (zh ? '本地数据' : 'Local data') : zh ? '页面计数器' : 'Page counter'}</h2>
            <output aria-live="polite">{count}</output>
            {settings ? (
              <>
                <p>
                  {zh
                    ? '计数保存在当前浏览器中。重置只会清除本例的计数。'
                    : 'This browser keeps your count. Reset affects only this demo.'}
                </p>
                <button className="button" onClick={() => save(0)}>
                  {zh ? '重置计数' : 'Reset count'}
                </button>
              </>
            ) : (
              <button className="button" onClick={() => save(count + 1)}>
                {zh ? '计数 +1' : 'Increment +1'}
              </button>
            )}
          </div>
        </section>
        <div className="after">
          <p>
            {zh
              ? '控制台使用 HashRouter，视图切换不重新加载文档。以下链接会离开应用，打开一个独立静态页面。'
              : 'HashRouter switches views without reloading. The next link leaves the app and opens a separate HTML document.'}
          </p>
          <More to={doc(zh, 'routing')}>{zh ? '打开静态路由指南' : 'Open the static routing guide'}</More>
        </div>
      </div>
    </Layout>
  )
}
createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <Dashboard />
  </HashRouter>,
)
