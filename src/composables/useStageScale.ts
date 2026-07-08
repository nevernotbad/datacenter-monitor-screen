import { onBeforeUnmount, onMounted } from 'vue';
import { DESIGN_HEIGHT, DESIGN_WIDTH } from '../config/files';

export function useStageScale(onResize?: () => void) {
  let resizeRaf = 0;

  function setStageScale() {
    const stage = document.getElementById('stage');
    if (!stage) return;

    if (window.matchMedia('(max-width: 980px)').matches) {
      stage.style.removeProperty('--stage-scale');
      stage.style.removeProperty('--stage-left');
      stage.style.removeProperty('--stage-top');
      onResize?.();
      return;
    }

    const safeGap = 8;
    const availableWidth = Math.max(320, window.innerWidth - safeGap * 2);
    const availableHeight = Math.max(240, window.innerHeight - safeGap * 2);
    const scale = Math.min(availableWidth / DESIGN_WIDTH, availableHeight / DESIGN_HEIGHT);
    const left = Math.max(safeGap, (window.innerWidth - DESIGN_WIDTH * scale) / 2);
    const top = Math.max(safeGap, (window.innerHeight - DESIGN_HEIGHT * scale) / 2);

    stage.style.setProperty('--stage-scale', scale.toFixed(5));
    stage.style.setProperty('--stage-left', `${left.toFixed(2)}px`);
    stage.style.setProperty('--stage-top', `${top.toFixed(2)}px`);
    onResize?.();
  }

  function onWindowResize() {
    window.cancelAnimationFrame(resizeRaf);
    resizeRaf = window.requestAnimationFrame(setStageScale);
  }

  onMounted(() => {
    setStageScale();
    window.addEventListener('resize', onWindowResize);
  });

  onBeforeUnmount(() => {
    window.cancelAnimationFrame(resizeRaf);
    window.removeEventListener('resize', onWindowResize);
  });

  return { setStageScale };
}
