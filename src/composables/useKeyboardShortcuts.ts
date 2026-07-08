import { onBeforeUnmount, onMounted } from 'vue';

export function useKeyboardShortcuts(actions: {
  refresh: () => void;
  pause: () => void;
  fullscreen: () => void;
}) {
  function onKeydown(event: KeyboardEvent) {
    if (event.key.toLowerCase() === 'f') actions.fullscreen();
    if (event.key.toLowerCase() === 'r') actions.refresh();
    if (event.code === 'Space') {
      event.preventDefault();
      actions.pause();
    }
  }

  onMounted(() => document.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown));
}
