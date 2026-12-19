import { defineComponent, h, type Component } from 'vue'
export default function wrap({ Page, path }: { Page: Component; path: string }) {
  return defineComponent({
    setup: () => () => h('article', { 'data-path': path }, [h(Page)]),
  })
}
