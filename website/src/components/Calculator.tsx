import { useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Layout, Intro, More } from './Layout'
import { doc, type Locale } from '../site'
import '../styles/demo.css'

export default function Calculator({ zh }: Locale) {
  const [seats, setSeats] = useState(3)
  const [yearly, billYearly] = useState(false)
  const title = zh ? '团队费用计算器' : 'Team pricing calculator'
  const copy = zh
    ? '初始报价直接来自 HTML。修改人数或切换计费周期，查看水合后的 React 如何更新价格。'
    : 'The initial quote is in the HTML. Change the seat count or billing cycle to see React hydrate this page.'
  const amount = seats * (yearly ? 120 : 12)
  return (
    <Layout zh={zh} path="demo/calculator/" mode="hydrated" title={title} description={copy}>
      <div className="wrap">
        <Intro title={title} copy={copy} tag={zh ? '按页水合演示' : 'Hydration demo'} />
        <section className="calc panel">
          <div>
            <h2>{zh ? '示例套餐' : 'Example plan'}</h2>
            <p>
              {zh
                ? '每人每月 $12，按年付费可省两个月。'
                : '$12 per seat each month. Pay annually to get two months free.'}
            </p>
            <div className="counter">
              <button
                aria-label={zh ? '减少一人' : 'Remove seat'}
                disabled={seats === 1}
                onClick={() => setSeats((n) => n - 1)}
              >
                <Minus size={18} />
              </button>
              <strong>
                {seats}
                {zh ? ' 人' : seats === 1 ? ' seat' : ' seats'}
              </strong>
              <button aria-label={zh ? '增加一人' : 'Add seat'} onClick={() => setSeats((n) => n + 1)}>
                <Plus size={18} />
              </button>
            </div>
            <label>
              <input type="checkbox" checked={yearly} onChange={(e) => billYearly(e.target.checked)} />{' '}
              {zh ? '按年计费' : 'Bill annually'}
            </label>
          </div>
          <div>
            <div className="eyebrow">{zh ? '预计费用' : 'Estimated total'}</div>
            <output aria-live="polite" aria-label={zh ? '总价' : 'Estimated total'}>
              ${amount}
            </output>
            <p>{yearly ? (zh ? '每年' : 'per year') : zh ? '每月' : 'per month'}</p>
          </div>
        </section>
        <div className="after">
          <p>
            {zh
              ? '只有中英文计算器页面启用了水合。返回文档，检查浏览器网络面板中的脚本请求。'
              : 'Only the two calculator URLs hydrate. Open the docs and check script requests in the Network panel.'}
          </p>
          <More to={doc(zh, 'hydration')}>{zh ? '了解按页水合' : 'How page hydration works'}</More>
        </div>
      </div>
    </Layout>
  )
}
