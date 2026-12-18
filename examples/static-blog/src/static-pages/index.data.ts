import type { PageData } from 'sidepages/react'
import posts, { type Summary } from '../posts'

export function load(): PageData<{ posts: Summary[] }> {
  return {
    props: {
      posts: posts.map(({ slug, title, description, category }) => ({ slug, title, description, category })),
    },
    head: { title: '开发笔记 · SidePages', description: '关于静态页面、混合路由和构建数据的开发笔记。' },
  }
}
