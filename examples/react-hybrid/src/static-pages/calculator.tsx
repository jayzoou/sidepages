import { useState } from 'react'
import '../site.css'
export default function Calculator({ seats, price }: { seats: number; price: number }) {
  const [count, setCount] = useState(seats)
  return (
    <main>
      <small>SIDEPAGES / React</small>
      <h1>费用计算器</h1>
      <p>每人每月 ¥{price}，按团队人数估算费用。</p>
      <p aria-live="polite">
        {count} 人 · 每月 ¥{count * price}
      </p>
      <div style={{ display: 'flex', gap: '1rem' }}>
        <button disabled={count <= 1} onClick={() => setCount(count - 1)}>
          减少一人
        </button>
        <button onClick={() => setCount(count + 1)}>增加一人</button>
      </div>
      <nav>
        <a href={import.meta.env.BASE_URL + 'help/'}>帮助文档</a>
        <a href={import.meta.env.BASE_URL + 'dashboard'}>返回控制台</a>
      </nav>
    </main>
  )
}
