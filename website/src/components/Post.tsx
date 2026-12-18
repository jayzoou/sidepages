import { ArrowLeft } from 'lucide-react'
import { Layout, More } from './Layout'
import { doc, href } from '../site'
import { posts, type Post } from '../content/posts'
import '../styles/sections.css'
export default function Article({ zh, slug, title, description, paragraphs }: Post) {
  const next = posts[(posts.findIndex((p) => p.slug === slug) + 1) % posts.length]
  return (
    <Layout zh={zh} path={'blog/' + slug + '/'} title={title} description={description}>
      <article className="wrap post">
        <a href={href(zh, 'blog/')}>
          <ArrowLeft size={16} /> {zh ? '所有文章' : 'All posts'}
        </a>
        <h1>{title}</h1>
        <p className="lead">{description}</p>
        {paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
        <div className="post-links">
          <More to={href(zh, 'blog/' + next.slug + '/')}>
            {zh ? '下一篇 · ' + next.cn.title : 'Next · ' + next.en.title}
          </More>
          <More to={doc(zh, 'blog')}>{zh ? '自己搭建静态博客' : 'Build this blog'}</More>
        </div>
      </article>
    </Layout>
  )
}
