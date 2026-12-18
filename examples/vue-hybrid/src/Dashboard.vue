<script setup lang="ts">
import { ref } from 'vue'
const base = import.meta.env.BASE_URL
const props = defineProps<{ initial: number }>()
const count = ref(props.initial)
function increment() {
  count.value++
  window.localStorage.setItem('sidepages:count', String(count.value))
}
</script>
<template>
  <main>
    <small>SidePages / Vue Router</small>
    <h1>项目控制台</h1>
    <p>点击计数按钮，进入帮助页再返回。浏览器会保留你的计数。</p>
    <button @click="increment">计数 {{ count }}</button>
    <nav><RouterLink to="/settings">应用设置</RouterLink><a :href="base + 'help/'">帮助文档</a></nav>
  </main>
</template>
