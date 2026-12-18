import '../site.css'
import type { Summary } from '../posts'

export default function Home({ posts }: { posts: Summary[] }) {
  return (
    <main>
      <header>
        <small>SIDEPAGES / NOTES</small>
        <h1>开发笔记</h1>
      </header>
      <ol>
        {posts.map((post, index) => (
          <li key={post.slug}>
            <a href={'./blog/' + encodeURIComponent(post.slug) + '/'}>
              <small>
                {String(index + 1).padStart(2, '0')} / {post.category}
              </small>
              <h2>
                {post.title}
                <span aria-hidden="true">↗</span>
              </h2>
              <p>{post.description}</p>
            </a>
          </li>
        ))}
      </ol>
    </main>
  )
}
