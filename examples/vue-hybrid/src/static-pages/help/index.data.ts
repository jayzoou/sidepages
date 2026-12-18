import type { PageData } from 'sidepages/vue'
import { guides } from '../../guides'
export function load(): PageData<{ guides: typeof guides }> {
  return {
    props: { guides },
    head: { title: '帮助文档 · SidePages', description: 'Vue 应用中的静态帮助中心' },
  }
}
