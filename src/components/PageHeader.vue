<script setup lang="ts">
import { computed } from 'vue';
import type { DashboardFrame } from '../types/monitor';

const props = defineProps<{
  frame: DashboardFrame | null;
  paused: boolean;
  theme: string;
}>();

const emit = defineEmits<{
  'update:theme': [value: string];
  refresh: [];
  pause: [];
  fullscreen: [];
}>();

const dateLabel = computed(() => {
  if (!props.frame) return '2026-07-08 周三';
  return new Date(props.frame.ts).toLocaleDateString('zh-CN', {
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
});

const clockLabel = computed(() => props.frame
  ? new Date(props.frame.ts).toLocaleTimeString('zh-CN', { hour12: false })
  : '--:--:--');
</script>

<template>
  <header class="noc-header">
    <div class="brand">
      <div class="brand-mark">SD</div>
      <div>
        <h1>SEA DATA LAB · NOC</h1>
        <p>数据中心运行监控指挥中心 / 2026 生产实习专题</p>
      </div>
    </div>

    <div class="clock-block">
      <span>{{ dateLabel }}</span>
      <strong>{{ clockLabel }}</strong>
    </div>

    <div class="header-actions">
      <label class="theme-picker">
        <span>主题</span>
        <select :value="theme" @change="emit('update:theme', ($event.target as HTMLSelectElement).value)">
          <option value="deep-sea">深海青蓝</option>
          <option value="amber-noc">琥珀暖光</option>
          <option value="ice-light">云白天青</option>
        </select>
      </label>
      <button type="button" @click="emit('refresh')">刷新</button>
      <button type="button" @click="emit('pause')">{{ paused ? '播放' : '暂停' }}</button>
      <button type="button" @click="emit('fullscreen')">全屏</button>
    </div>
  </header>
</template>
