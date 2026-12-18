import type { StaticPath } from 'sidepages/react'
import posts, { type Post } from '../../posts'

export function getStaticPaths(): StaticPath<{ post: Post }>[] {
  return posts.map((post) => ({
    params: { slug: post.slug },
    props: { post },
    head: { title: post.title, description: post.description },
  }))
}
