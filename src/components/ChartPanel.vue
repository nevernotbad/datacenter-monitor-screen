<script setup lang="ts">
defineProps<{
  title: string;
  subtitle: string;
  chartId?: string;
  panelClass: string;
}>();
</script>

<template>
  <article class="panel" :class="panelClass">
    <div class="panel-head">
      <span>{{ title }}</span>
      <b>{{ subtitle }}</b>
    </div>
    <slot>
      <div v-if="chartId" :id="chartId" class="chart"></div>
    </slot>
  </article>
</template>
