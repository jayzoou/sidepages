<script setup lang="ts">
import '../../site.css'
defineProps<{ title: string; text: string }>()
const base = import.meta.env.BASE_URL
</script>
<template>
  <main>
    <small>SidePages / HTML</small>
    <h1>{{ title }}</h1>
    <p>{{ text }}</p>
    <nav><a :href="base + 'help/'">全部帮助</a><a :href="base + 'dashboard'">返回控制台</a></nav>
  </main>
</template>
