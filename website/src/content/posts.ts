import type { StaticPath } from 'sidepages/react'
export const posts = [
  {
    slug: 'a-page-next-to-an-app',
    en: {
      title: 'A help page beside an app',
      description: 'Keep the dashboard in the router and give the help page its own HTML.',
      paragraphs: [
        'A dashboard might read a session from local storage before the first render. A visitor looking for keyboard shortcuts needs none of that state. Put the shortcuts in a separate help component and let Vite build both destinations.',
        'Create src/static-pages/help.tsx or help.vue, then open /help/ directly. View the page source. The instructions should already be there. A normal anchor in the dashboard lets the browser request that document.',
        'If the help center grows, reserve /help/ with staticScopes. Someone opening a broken article link will see a real 404 instead of landing back in the dashboard.',
      ],
    },
    cn: {
      title: '给控制台加一个帮助页',
      description: '保留应用路由，为帮助内容单独生成 HTML。',
      paragraphs: [
        '控制台启动时可能先从本地存储读取登录状态。只想查询快捷键的读者并不需要这些信息。把快捷键说明写成单独的帮助页组件，让 Vite 同时构建两个入口。',
        '创建 src/static-pages/help.tsx 或 help.vue，然后直接访问 /help/。查看网页源代码，里面应该已经有完整说明。在控制台中使用普通链接，就能让浏览器直接请求这份文档。',
        '当帮助中心扩展到多篇文章时，用 staticScopes 保留 /help/。读者打开失效的文章链接会收到真正的 404，避免误入控制台。',
      ],
    },
  },
  {
    slug: 'one-template-many-posts',
    en: {
      title: 'One template, many posts',
      description: 'Follow an article from a data record to a standalone page.',
      paragraphs: [
        'This blog uses one article component for every post in a language. At build time, getStaticPaths() maps each record to a slug, the props needed for rendering and the page title and description.',
        'The path parameter names the output directory. The component receives the article as props and renders a heading, paragraphs and a link to another article. Renaming a title leaves the URL intact as long as the slug stays the same.',
        'Open the network panel and follow the next link. The browser requests a new HTML document. No client router or article data request is needed.',
      ],
    },
    cn: {
      title: '一个模板，多篇文章',
      description: '从一条数据记录到一份独立 HTML，看看这篇文章是怎样生成的。',
      paragraphs: [
        '这个博客的同一语言下，所有文章共用一个组件。构建时，getStaticPaths() 为每条记录提供路径参数、渲染需要的 props、标题和摘要。',
        '路径参数决定输出目录名。组件从 props 读取文章，渲染标题、段落和下一篇链接。只要 slug 不变，更换文章标题就不会影响已有链接。',
        '打开网络面板，点击下一篇。浏览器会直接请求新的 HTML 文档，无需先加载前端路由或单独请求文章数据。',
      ],
    },
  },
]
export type Post = { zh: boolean; slug: string; title: string; description: string; paragraphs: string[] }
export function articles(zh: boolean): StaticPath<Post>[] {
  return posts.map(({ slug, en, cn }) => {
    const article = zh ? cn : en
    return {
      params: { slug },
      props: { zh, slug, ...article },
      head: { title: article.title + ' · SidePages', description: article.description },
    }
  })
}
