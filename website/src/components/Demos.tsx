import { ArrowUpRight, FileText, PanelsTopLeft, MousePointerClick } from 'lucide-react'
import { href, appURL, type Locale } from '../site'
import '../styles/demos.css'
export function Demos({ zh, heading: Heading = 'h3' }: Locale & { heading?: 'h2' | 'h3' }) {
  const choices = [
    {
      title: zh ? '静态博客' : 'Static blog',
      tag: 'SSG',
      icon: FileText,
      url: href(zh, 'blog/'),
      copy: zh
        ? '关闭 JavaScript 也能阅读。一个模板生成多篇独立文章。'
        : 'Read articles with JavaScript disabled. One template generates every post.',
    },
    {
      title: zh ? '费用计算器' : 'Pricing calculator',
      tag: 'Hydration',
      icon: MousePointerClick,
      url: href(zh, 'demo/calculator/'),
      copy: zh
        ? '先看静态报价，再调整人数。只有这个页面需要水合。'
        : 'Start with a pre-rendered quote. Change the team size to update it.',
    },
    {
      title: zh ? '项目控制台' : 'App dashboard',
      tag: 'SPA',
      icon: PanelsTopLeft,
      url: appURL(zh),
      copy: zh
        ? '在 React Router 中切换页面、更新状态，再跳回静态文档。'
        : 'Move between React Router views, keep your state, then jump back to static docs.',
    },
  ]
  return (
    <div className="demo-grid">
      {choices.map(({ icon: Icon, title, tag, url, copy }) => (
        <a key={tag} href={url} className="demo-tile">
          <div>
            <Icon size={23} />
            <span>{tag}</span>
            <ArrowUpRight size={21} />
          </div>
          <Heading>{title}</Heading>
          <p>{copy}</p>
        </a>
      ))}
    </div>
  )
}
