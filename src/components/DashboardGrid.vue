<script setup lang="ts">
import { computed } from 'vue';
import ChartPanel from './ChartPanel.vue';
import HostMatrix from './HostMatrix.vue';
import AlertStream from './AlertStream.vue';
import type { DashboardFrame, StaticModel } from '../types/monitor';
import { tsLabel } from '../utils/format';

const props = defineProps<{
  frame: DashboardFrame;
  model: StaticModel;
}>();

const timelineLabel = computed(() => `${tsLabel(props.frame.ts, 'date')} ${tsLabel(props.frame.ts)} / ${props.model.timestamps.length} HOURS`);
</script>

<template>
  <section class="dashboard-grid">
    <ChartPanel title="机房容量分布" subtitle="IDC DISTRIBUTION" chart-id="idc-pie" panel-class="panel-idc" />
    <ChartPanel title="硬件型号分布" subtitle="SERVER MODELS" chart-id="model-rose" panel-class="panel-model" />
    <ChartPanel title="主机风险排行 TOP10" subtitle="RISK RANKING" chart-id="host-risk" panel-class="panel-rank" />
    <ChartPanel title="核心指标 24H 时序" :subtitle="timelineLabel" chart-id="core-trend" panel-class="panel-main" />
    <ChartPanel title="今日健康仪表" subtitle="HEALTH SCORE" chart-id="health-gauge" panel-class="panel-health" />
    <ChartPanel title="主机健康矩阵" subtitle="20 HOSTS · 4×5" panel-class="panel-heat">
      <HostMatrix :hosts="frame.hostStatus" />
    </ChartPanel>
    <ChartPanel title="网络吞吐 24H" subtitle="NET I/O STACKED" chart-id="network-trend" panel-class="panel-network" />
    <ChartPanel title="磁盘读写 TOP10" subtitle="DISK R/W · MB/s" chart-id="disk-top" panel-class="panel-disk" />
    <ChartPanel title="实时告警流" :subtitle="`${frame.alerts.length} EVENTS`" panel-class="panel-alert">
      <AlertStream :alerts="frame.alerts" />
    </ChartPanel>
  </section>
</template>
