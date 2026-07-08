import type { HostDetail, MetricRow, ModDetail, RawDataset } from '../types/monitor';
import { FILES } from '../config/files';

async function loadTsv(path: string) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} 加载失败`);
  const text = await response.text();
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split('\t');
  return lines.slice(1).filter(Boolean).map((line) => {
    const cells = line.split('\t');
    return Object.fromEntries(headers.map((key, index) => [key, cells[index] ?? '']));
  });
}

function parseMetricRows(rows: Record<string, string>[]): MetricRow[] {
  return rows.map((row) => ({
    ts: Number(row.ts),
    hostid: row.hostid,
    type: row.type as 'disk' | 'pref',
    mod: row.mod,
    value: Number(row.value),
    tag: row.tag,
  }));
}

function parseHostRows(rows: Record<string, string>[]): HostDetail[] {
  return rows.map((row) => ({
    hostid: row.hostid,
    hostname: row.hostname,
    owner: row.owner,
    model: row.model,
    location1: row.location1,
    location2: row.location2,
  }));
}

function parseModRows(rows: Record<string, string>[]): ModDetail[] {
  return rows.map((row) => ({
    mod: row.mod,
    type: row.type as 'disk' | 'pref',
    metric_desc: row.metric_desc || row.desc || '',
    unit: row.unit,
    tag: row.tag,
  }));
}

export async function loadRawDataset(): Promise<RawDataset> {
  const [hosts, mods, disk, pref] = await Promise.all([
    loadTsv(FILES.hosts).then(parseHostRows),
    loadTsv(FILES.mods).then(parseModRows),
    loadTsv(FILES.disk).then(parseMetricRows),
    loadTsv(FILES.pref).then(parseMetricRows),
  ]);

  return { hosts, mods, disk, pref };
}
