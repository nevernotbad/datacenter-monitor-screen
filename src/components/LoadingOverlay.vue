<script setup lang="ts">
defineProps<{
  loading: boolean;
  error: string;
}>();
</script>

<template>
  <div v-if="loading || error" id="loading" class="loading">
    <div class="loading-card">
      <strong>SEA DATA LAB</strong>
      <span>{{ error || '正在装载四张明细数据并构建监控模型...' }}</span>
    </div>
  </div>
</template>
