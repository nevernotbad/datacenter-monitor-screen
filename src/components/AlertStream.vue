<script setup lang="ts">
import { ref } from 'vue';
import type { AlertEvent } from '../types/monitor';

defineProps<{ alerts: AlertEvent[] }>();

const dialog = ref<HTMLDialogElement | null>(null);
const active = ref<AlertEvent | null>(null);

function openAlert(alert: AlertEvent) {
  active.value = alert;
  dialog.value?.showModal();
}
</script>

<template>
  <div id="alert-stream" class="alert-stream">
    <div
      v-for="(alert, index) in alerts"
      :key="`${alert.time}-${index}`"
      class="alert-item"
      :class="alert.level"
      @click="openAlert(alert)"
    >
      <span class="alert-level">{{ alert.level === 'danger' ? '严重' : '预警' }}</span>
      <span class="alert-msg">{{ alert.msg }}</span>
      <span class="alert-time">{{ alert.time }}</span>
    </div>
  </div>

  <dialog ref="dialog" class="alert-dialog">
    <form method="dialog">
      <button class="dialog-close">×</button>
    </form>
    <h2>{{ active?.level === 'danger' ? '严重告警' : '预警提示' }}</h2>
    <p>{{ active ? `${active.time} · ${active.host.location1} · ${active.msg}` : '' }}</p>
  </dialog>
</template>
