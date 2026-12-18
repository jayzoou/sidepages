<script setup lang="ts">
import '../site.css'
const base = import.meta.env.BASE_URL
</script>
<template>
  <Teleport to="head"><title>找不到帮助页 · SidePages</title></Teleport>
  <main>
    <small>SidePages / 404</small>
    <h1>找不到帮助页</h1>
    <a :href="base + 'help/'">全部帮助</a>
  </main>
</template>
