import { lazy, Suspense, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Routes, Route, Link } from 'react-router-dom'
import './site.css'

// Intentionally browser-only. Static rendering must never evaluate this module.
const initial = window.localStorage.getItem('sidepages:count')
const Settings = lazy(() => import('./Settings'))

function Dashboard() {
  const [count, setCount] = useState(Number(initial))
  return (
    <main>
      <small>SIDEPAGES / SPA</small>
      <h1>项目控制台</h1>
      <p>这里是已有的 React 应用。点击按钮，刷新后数字仍会保留。</p>
      <button
        onClick={() => {
          window.localStorage.setItem('sidepages:count', String(count + 1))
          setCount(count + 1)
        }}
      >
        计数 {count}
      </button>
      <nav>
        <Link to="/settings">应用设置</Link>
        <a href={import.meta.env.BASE_URL + 'help/'}>帮助文档</a>
      </nav>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}>
    <Suspense fallback={<p>加载中…</p>}>
      <Routes>
        <Route path="/settings" element={<Settings />} />
        <Route path="*" element={<Dashboard />} />
      </Routes>
    </Suspense>
  </BrowserRouter>,
)
