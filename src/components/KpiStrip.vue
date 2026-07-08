<script setup lang="ts">
import type { KpiItem } from '../types/monitor';
import { fmt } from '../utils/format';

defineProps<{ items: KpiItem[] }>();
</script>

<template>
  <section id="kpi-strip" class="kpi-strip">
    <div v-for="item in items" :key="item.label" class="kpi-card" :class="{ hot: item.hot }">
      <div class="kpi-label">{{ item.label }}</div>
      <div class="kpi-value">
        {{ fmt(item.value, Number.isInteger(item.value) ? 0 : 1) }}<small>{{ item.unit }}</small>
      </div>
      <div class="kpi-trend">{{ item.trend }}</div>
    </div>
  </section>
</template>
