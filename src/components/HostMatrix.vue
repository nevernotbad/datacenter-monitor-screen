<script setup lang="ts">
import type { HostStatus } from '../types/monitor';
import { fmt } from '../utils/format';

defineProps<{ hosts: HostStatus[] }>();

function statusClass(host: HostStatus) {
  if (host.risk >= 78) return 'bad';
  if (host.risk >= 58) return 'warn';
  return '';
}
</script>

<template>
  <div id="host-matrix" class="host-matrix">
    <button
      v-for="host in hosts"
      :key="host.hostid"
      type="button"
      class="host-cell"
      :class="statusClass(host)"
      :title="`${host.hostname} CPU ${fmt(host.cpu)}% / 内存 ${fmt(host.memory)}%`"
    >
      <span>{{ host.hostid.replace('host', 'H') }}</span>
      <small>{{ fmt(host.health, 0) }}分</small>
    </button>
  </div>
</template>
