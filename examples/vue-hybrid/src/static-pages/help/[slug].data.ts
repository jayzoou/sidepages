import type { StaticPath } from 'sidepages/vue'
import { guides } from '../../guides'
export function getStaticPaths(): StaticPath<{ title: string; text: string }>[] {
  return guides.map(({ slug, title, text }) => ({
    params: { slug },
    props: { title, text },
    head: { title, description: text },
  }))
}
