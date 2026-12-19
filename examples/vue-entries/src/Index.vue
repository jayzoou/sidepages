<script setup lang="ts">
import { ref } from 'vue'
const count = ref(0)
</script>
<template>
  <h1>Notebook</h1>
  <p>Read the <a href="/help/">help page</a> without JavaScript.</p>
  <button @click="count++">Count {{ count }}</button>
</template>
<style scoped>
button {
  padding: 8px;
}
</style>
