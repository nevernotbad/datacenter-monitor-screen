<script setup lang="ts">
import { computed } from 'vue';
import type { DashboardFrame, RawDataset } from '../types/monitor';
import { fmt, tsLabel } from '../utils/format';

const props = defineProps<{
  frame: DashboardFrame;
  raw: RawDataset;
  paused: boolean;
  intervalMs: number;
}>();

const flow = computed(() => {
  const items = [
    ['采集时间', `${tsLabel(props.frame.ts, 'date')} ${tsLabel(props.frame.ts)}`],
    ['明细总量', `${(props.raw.disk.length + props.raw.pref.length).toLocaleString()} 条`],
    ['平均健康', `${fmt(props.frame.gauges.health)} 分`],
    ['CPU均值', `${fmt(props.frame.gauges.cpu)}%`],
    ['内存均值', `${fmt(props.frame.gauges.memory)}%`],
    ['网络吞吐', `${fmt(props.frame.gauges.net / 1024)} GB/s`],
  ];
  return [...items, ...items];
});
</script>

<template>
  <footer class="data-ticker">
    <span>LIVE DATA FLOW</span>
    <div id="ticker-track" class="ticker-track">
      <span v-for="(item, index) in flow" :key="index">{{ item[0] }} <b>{{ item[1] }}</b></span>
    </div>
    <span>{{ paused ? 'PAUSED' : `AUTO ${Math.round(intervalMs / 1000)}s` }}</span>
  </footer>
</template>
