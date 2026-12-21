import { ArrowLeft, ArrowRight, ChevronDown, BookOpen } from 'lucide-react'
import { chapters, chapterTitle, doc, tag, version, type Chapter } from '../site'
import { Layout } from './Layout'
import '../styles/docs.css'
export type Article = { zh: boolean; slug: Chapter; html: string; toc: { id: string; text: string }[] }

export default function Docs({ zh, slug, html, toc }: Article) {
  const groups = [
    [zh ? '入门' : 'Get started', 0, 4],
    [zh ? '核心概念' : 'Core concepts', 4, 9],
    [zh ? '参考' : 'Reference', 9, chapters.length],
  ] as const
  const title = chapterTitle(zh, slug)
  const contentsLabel = zh ? '本页内容' : 'On this page'
  const contents = toc.map(({ id, text }) => (
    <a href={'#' + id} key={id}>
      {text}
    </a>
  ))
  const index = chapters.findIndex((c) => c[0] === slug)
  const prev = chapters[index - 1],
    next = chapters[index + 1]
  const menu = (
    <nav aria-label={zh ? '文档目录' : 'Documentation'}>
      {groups.map(([name, start, end]) => (
        <div key={name}>
          <strong>{name}</strong>
          {chapters.slice(start, end).map(([id, en, cn]) => (
            <a key={id} aria-current={slug === id ? 'page' : undefined} href={doc(zh, id)}>
              {zh ? cn : en}
            </a>
          ))}
        </div>
      ))}
    </nav>
  )
  return (
    <Layout
      zh={zh}
      path={'docs/' + slug + '/'}
      title={title}
      description={
        zh
          ? 'SidePages ' +
            version +
            ' 文档 · ' +
            title +
            '。在 React 或 Vue 的 Vite 项目中构建独立的静态页面。'
          : 'SidePages ' +
            version +
            ' documentation · ' +
            title +
            '. Build static pages alongside your React or Vue app with Vite.'
      }
    >
      <div className="wrap manual">
        <aside className="side">{menu}</aside>
        <details className="small-nav">
          <summary>
            <BookOpen size={16} />
            {zh ? '文档目录' : 'Documentation'}
            <ChevronDown size={16} />
          </summary>
          {menu}
        </details>
        <article>
          <div className="eyebrow">
            {zh ? '文档' : 'Docs'} / {tag}
          </div>
          <h1>{title}</h1>
          {toc.length > 4 && (
            <details className="page-index">
              <summary>
                {contentsLabel} <ChevronDown size={16} />
              </summary>
              <nav aria-label={contentsLabel}>{contents}</nav>
            </details>
          )}
          <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />
          <nav className="pager">
            {prev && (
              <a href={doc(zh, prev[0])}>
                <ArrowLeft size={15} />
                {prev[zh ? 2 : 1]}
              </a>
            )}
            {next && (
              <a href={doc(zh, next[0])}>
                {next[zh ? 2 : 1]}
                <ArrowRight size={15} />
              </a>
            )}
          </nav>
        </article>
        <aside className="toc">
          <strong>{contentsLabel}</strong>
          {contents}
        </aside>
      </div>
    </Layout>
  )
}
