import type { ThemeColors } from '../types/monitor';

export function readThemeColors(): ThemeColors {
  const css = getComputedStyle(document.body);
  return {
    text: css.getPropertyValue('--text').trim(),
    muted: css.getPropertyValue('--muted').trim(),
    primary: css.getPropertyValue('--primary').trim(),
    secondary: css.getPropertyValue('--secondary').trim(),
    good: css.getPropertyValue('--good').trim(),
    warn: css.getPropertyValue('--warn').trim(),
    bad: css.getPropertyValue('--bad').trim(),
    a: css.getPropertyValue('--chart-a').trim(),
    b: css.getPropertyValue('--chart-b').trim(),
    c: css.getPropertyValue('--chart-c').trim(),
    d: css.getPropertyValue('--chart-d').trim(),
    e: css.getPropertyValue('--chart-e').trim(),
  };
}
