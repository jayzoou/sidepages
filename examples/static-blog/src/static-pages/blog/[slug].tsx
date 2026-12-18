import '../../site.css'
import type { Post } from '../../posts'

export default function Article({ post }: { post: Post }) {
  return (
    <main>
      <a href="../../">← 返回笔记</a>
      <article>
        <header>
          <small>SIDEPAGES / {post.category}</small>
          <h1>{post.title}</h1>
          <p>{post.description}</p>
        </header>
        {post.paragraphs.map((text, index) => (
          <p key={index}>{text}</p>
        ))}
      </article>
    </main>
  )
}
