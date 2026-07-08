import { computed, ref, shallowRef } from 'vue';
import { defineStore } from 'pinia';
import type { RawDataset, StaticModel } from '../types/monitor';
import { DEFAULT_INTERVAL_MS, THEME_STORAGE_KEY } from '../config/files';
import { loadRawDataset } from '../services/rawDataService';
import { buildFrame, buildStaticModel } from '../services/monitorModelService';
import { createLogger } from '../utils/logger';

const logger = createLogger('monitor-store');

export const useMonitorStore = defineStore('monitor', () => {
  const raw = shallowRef<RawDataset | null>(null);
  const model = shallowRef<StaticModel | null>(null);
  const frameIndex = ref(0);
  const paused = ref(false);
  const loading = ref(true);
  const error = ref('');
  const intervalMs = ref(DEFAULT_INTERVAL_MS);
  const timer = ref<number | null>(null);
  const theme = ref(localStorage.getItem(THEME_STORAGE_KEY) || 'deep-sea');

  const currentFrame = computed(() => {
    if (!model.value) return null;
    return buildFrame(model.value, frameIndex.value);
  });

  async function load() {
    loading.value = true;
    error.value = '';
    try {
      raw.value = await loadRawDataset();
      model.value = buildStaticModel(raw.value);
      frameIndex.value = Math.min(23, model.value.timestamps.length - 1);
      logger.info('dashboard model built', {
        hosts: raw.value.hosts.length,
        mods: raw.value.mods.length,
        diskRows: raw.value.disk.length,
        prefRows: raw.value.pref.length,
      });
    } catch (err) {
      error.value = err instanceof Error ? err.message : String(err);
      logger.error('dashboard load failed', { error: error.value });
    } finally {
      loading.value = false;
    }
  }

  function nextFrame(force = false) {
    if (!force && paused.value) return;
    if (!model.value?.timestamps.length) return;
    frameIndex.value = (frameIndex.value + 1) % model.value.timestamps.length;
  }

  function restartTimer() {
    stopTimer();
    timer.value = window.setInterval(() => nextFrame(false), intervalMs.value);
  }

  function stopTimer() {
    if (timer.value) window.clearInterval(timer.value);
    timer.value = null;
  }

  function togglePaused() {
    paused.value = !paused.value;
  }

  function setTheme(value: string) {
    theme.value = value;
    localStorage.setItem(THEME_STORAGE_KEY, value);
  }

  return {
    raw,
    model,
    frameIndex,
    paused,
    loading,
    error,
    intervalMs,
    theme,
    currentFrame,
    load,
    nextFrame,
    restartTimer,
    stopTimer,
    togglePaused,
    setTheme,
  };
});
