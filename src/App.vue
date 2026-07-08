<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import PageHeader from './components/PageHeader.vue';
import KpiStrip from './components/KpiStrip.vue';
import DashboardGrid from './components/DashboardGrid.vue';
import DataTicker from './components/DataTicker.vue';
import LoadingOverlay from './components/LoadingOverlay.vue';
import { useMonitorStore } from './stores/monitorStore';
import { disposeCharts, renderCharts, resizeCharts } from './services/chartRenderer';
import { useBackground } from './composables/useBackground';
import { useStageScale } from './composables/useStageScale';
import { useKeyboardShortcuts } from './composables/useKeyboardShortcuts';
import { createLogger, installGlobalErrorHandlers } from './utils/logger';

const logger = createLogger('app');
const store = useMonitorStore();
const spaceBg = ref<HTMLCanvasElement | null>(null);
const frame = computed(() => store.currentFrame);
const model = computed(() => store.model);

function refresh() {
  store.nextFrame(true);
}

function togglePause() {
  store.togglePaused();
}

function toggleFullscreen() {
  if (!document.fullscreenElement) void document.documentElement.requestFullscreen();
  else void document.exitFullscreen();
}

function onVisibilityChange() {
  if (document.hidden) store.stopTimer();
  else store.restartTimer();
}

useBackground(spaceBg);
useStageScale(resizeCharts);
useKeyboardShortcuts({ refresh, pause: togglePause, fullscreen: toggleFullscreen });

watch(() => store.theme, async (theme) => {
  document.body.dataset.theme = theme;
  disposeCharts();
  await nextTick();
  if (frame.value && model.value) renderCharts(frame.value, model.value);
});

watch(frame, async (value) => {
  await nextTick();
  if (value && model.value) renderCharts(value, model.value);
}, { flush: 'post' });

onMounted(async () => {
  installGlobalErrorHandlers(logger);
  document.body.dataset.theme = store.theme;
  document.addEventListener('visibilitychange', onVisibilityChange);
  await store.load();
  store.restartTimer();
});

onBeforeUnmount(() => {
  store.stopTimer();
  disposeCharts();
  document.removeEventListener('visibilitychange', onVisibilityChange);
});
</script>

<template>
  <canvas id="space-bg" ref="spaceBg" aria-hidden="true"></canvas>

  <div id="viewport" class="viewport">
    <main id="stage" class="stage">
      <PageHeader
        :frame="frame"
        :paused="store.paused"
        :theme="store.theme"
        @update:theme="store.setTheme"
        @refresh="refresh"
        @pause="togglePause"
        @fullscreen="toggleFullscreen"
      />

      <KpiStrip :items="frame?.kpis ?? []" />

      <DashboardGrid
        v-if="frame && model"
        :frame="frame"
        :model="model"
      />

      <DataTicker
        v-if="frame && store.raw"
        :frame="frame"
        :raw="store.raw"
        :paused="store.paused"
        :interval-ms="store.intervalMs"
      />
    </main>
  </div>

  <LoadingOverlay :loading="store.loading" :error="store.error" />
</template>
