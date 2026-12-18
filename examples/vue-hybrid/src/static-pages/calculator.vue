<script setup lang="ts">
import { ref } from 'vue'
import '../site.css'
const props = defineProps<{ seats: number; price: number }>()
const count = ref(props.seats)
const base = import.meta.env.BASE_URL
</script>
<template>
  <main>
    <small>SidePages / Vue</small>
    <h1>费用计算器</h1>
    <p>每人每月 ¥{{ price }}，按团队人数估算费用。</p>
    <p aria-live="polite">{{ count }} 人 · 每月 ¥{{ count * price }}</p>
    <div>
      <button :disabled="count <= 1" @click="count--">减少一人</button>
      <button @click="count++">增加一人</button>
    </div>
    <nav><a :href="base + 'help/'">帮助文档</a><a :href="base + 'dashboard'">返回控制台</a></nav>
  </main>
</template>
<style scoped>
div {
  display: flex;
  gap: 1rem;
}
button:disabled {
  opacity: 0.5;
  cursor: default;
}
</style>
