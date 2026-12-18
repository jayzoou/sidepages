import { Link } from 'react-router-dom'

export default function Settings() {
  return (
    <main>
      <small>SIDEPAGES / SPA</small>
      <h1>应用设置</h1>
      <Link to="/dashboard">返回控制台</Link>
    </main>
  )
}
