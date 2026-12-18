<script setup lang="ts">
import '../../site.css'
import type { guides as articles } from '../../guides'
defineProps<{ guides: typeof articles }>()
const base = import.meta.env.BASE_URL
</script>
<template>
  <main>
    <small>SidePages / HTML</small>
    <h1>帮助文档</h1>
    <details>
      <summary>关闭 JavaScript 还能阅读吗？</summary>
      <p>可以。正文、折叠面板和文章链接都使用原生 HTML。</p>
    </details>
    <ul>
      <li v-for="guide in guides" :key="guide.slug">
        <a :href="base + 'help/' + guide.slug + '/'">{{ guide.title }}</a>
      </li>
    </ul>
    <nav><a :href="base + 'calculator/'">费用计算器</a><a :href="base + 'dashboard'">返回控制台</a></nav>
  </main>
</template>
<style scoped>
details {
  background: #edf4ef;
  padding: 1rem;
  border-radius: 12px;
}
summary {
  cursor: pointer;
  font-weight: 600;
}
ul {
  padding-left: 1.3em;
}
li + li {
  margin-top: 0.5rem;
}
</style>
