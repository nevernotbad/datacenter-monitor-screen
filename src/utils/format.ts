export const fmt = (value: number | string | undefined, digits = 1) => Number(value || 0).toFixed(digits);
export const clamp = (value: number, min = 0, max = 100) => Math.max(min, Math.min(max, value));
export const avg = (values: number[]) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
export const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export function countBy<T>(rows: T[], getter: (row: T) => string) {
  const map = new Map<string, number>();
  rows.forEach((row) => {
    const key = getter(row) || '未知';
    map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

export function tsLabel(ts: number, mode = 'time') {
  const dt = new Date(ts);
  if (mode === 'date') return dt.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
  return dt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

export function colorToArea(color: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color },
      { offset: 1, color: 'rgba(0,0,0,0)' },
    ],
  };
}
