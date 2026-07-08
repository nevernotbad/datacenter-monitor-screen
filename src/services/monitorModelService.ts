import type { DashboardFrame, DiskModel, HostDetail, HostStatus, MetricRow, RawDataset, StaticModel } from '../types/monitor';
import { avg, clamp, countBy, sum, tsLabel } from '../utils/format';

export function memoryRate(metrics: Record<string, number>) {
  const used = Number(metrics.mem_used || 0);
  const total = used + Number(metrics.mem_free || 0) + Number(metrics.mem_buff || 0) + Number(metrics.mem_cache || 0);
  return total ? used / total * 100 : 0;
}

export function buildStaticModel(raw: RawDataset): StaticModel {
  const hostById = new Map(raw.hosts.map((host) => [host.hostid, host]));
  const prefByTs = new Map<number, Map<string, Record<string, number>>>();

  raw.pref.forEach((row) => {
    if (!prefByTs.has(row.ts)) prefByTs.set(row.ts, new Map());
    const hostMap = prefByTs.get(row.ts)!;
    if (!hostMap.has(row.hostid)) hostMap.set(row.hostid, {});
    hostMap.get(row.hostid)![row.mod] = row.value;
  });

  return {
    hosts: raw.hosts,
    mods: raw.mods,
    prefByTs,
    timestamps: [...prefByTs.keys()].sort((a, b) => a - b),
    hostById,
    idcDistribution: countBy(raw.hosts, (host) => host.location1).map(([name, value]) => ({ name, value })),
    modelDistribution: countBy(raw.hosts, (host) => host.model).map(([name, value]) => ({ name, value })),
    metricDistribution: countBy(raw.mods, (mod) => mod.tag).map(([name, value]) => ({ name, value })),
    diskModel: buildDiskModel(raw.disk, hostById),
  };
}

function buildDiskModel(diskRows: MetricRow[], hostById: Map<string, HostDetail>): DiskModel {
  const latest = Math.max(...diskRows.map((row) => row.ts));
  const cutoff = latest - 7 * 24 * 3600 * 1000;
  const util = new Map<string, { hostid: string; disk: string; values: number[] }>();
  const io = new Map<string, { hostid: string; disk: string; read: number[]; write: number[] }>();

  diskRows.forEach((row) => {
    if (row.ts < cutoff) return;
    const diskName = row.mod.split('_')[0];
    const key = `${row.hostid}:${diskName}`;
    if (row.tag === 'disk_util_percent') {
      if (!util.has(key)) util.set(key, { hostid: row.hostid, disk: diskName, values: [] });
      util.get(key)!.values.push(row.value);
    }
    if (row.tag === 'disk_rw_sectors') {
      if (!io.has(key)) io.set(key, { hostid: row.hostid, disk: diskName, read: [], write: [] });
      const target = row.mod.endsWith('_read') ? 'read' : 'write';
      io.get(key)![target].push(row.value / 2048);
    }
  });

  const utilByHost = new Map<string, number>();
  [...util.values()].forEach((item) => {
    const maxUtil = Math.max(...item.values);
    utilByHost.set(item.hostid, Math.max(utilByHost.get(item.hostid) || 0, maxUtil));
  });

  const diskTop = [...io.values()].map((item) => {
    const host = hostById.get(item.hostid);
    return {
      name: `${item.hostid}-${item.disk}`,
      hostid: item.hostid,
      idc: host?.location1 || '',
      read: avg(item.read),
      write: avg(item.write),
      total: avg(item.read) + avg(item.write),
    };
  }).sort((a, b) => b.total - a.total).slice(0, 10);

  return { utilByHost, diskTop };
}

export function buildFrame(model: StaticModel, index: number): DashboardFrame {
  const ts = model.timestamps[index];
  const hostMetrics = model.prefByTs.get(ts) || new Map();
  const hostStatus = model.hosts.map((host) => buildHostStatus(host, hostMetrics.get(host.hostid) || {}, model));
  const alerts = buildAlerts(hostStatus, ts);
  const avgHealth = avg(hostStatus.map((host) => host.health));
  const avgCpu = avg(hostStatus.map((host) => host.cpu));
  const avgMem = avg(hostStatus.map((host) => host.memory));
  const totalNet = sum(hostStatus.map((host) => host.netIn + host.netOut));

  return {
    ts,
    hostStatus,
    trend: trendWindow(model, index, 24),
    idcHealth: buildIdcHealth(hostStatus),
    alerts,
    kpis: [
      { label: '主机总数', value: model.hosts.length, unit: '台', trend: 'ONLINE' },
      { label: '机房数量', value: model.idcDistribution.length, unit: '个', trend: 'IDC' },
      { label: '指标字典', value: model.mods.length, unit: '项', trend: 'MOD' },
      { label: '平均健康', value: avgHealth, unit: '分', trend: avgHealth >= 75 ? '+ 稳定' : '! 关注', hot: avgHealth < 70 },
      { label: 'CPU均值', value: avgCpu, unit: '%', trend: avgCpu >= 70 ? '! 高' : '+ 正常', hot: avgCpu >= 70 },
      { label: '告警事件', value: alerts.length, unit: '条', trend: alerts.length ? '! 活跃' : '+ 无', hot: alerts.length > 0 },
    ],
    gauges: { health: avgHealth, cpu: avgCpu, memory: avgMem, net: totalNet },
  };
}

function buildHostStatus(host: HostDetail, metrics: Record<string, number>, model: StaticModel): HostStatus {
  const cpu = Number(metrics.cpu_usage || 0);
  const memory = memoryRate(metrics);
  const load = Number(metrics.load1 || 0);
  const netIn = Number(metrics.net_in || 0);
  const netOut = Number(metrics.net_out || 0);
  const disk = Number(model.diskModel.utilByHost.get(host.hostid) || 0);
  const risk = clamp(cpu * 0.36 + memory * 0.24 + Math.min(load * 2.5, 30) * 0.18 + disk * 0.22);
  const health = clamp(100 - risk);
  return { ...host, cpu, memory, load, netIn, netOut, disk, health, risk, procTotal: Number(metrics.proc_total || 0) };
}

function trendWindow(model: StaticModel, index: number, count: number) {
  const start = Math.max(0, index - count + 1);
  return model.timestamps.slice(start, index + 1).map((ts) => {
    const hostMap = model.prefByTs.get(ts) || new Map();
    const rows = [...hostMap.values()];
    return {
      label: tsLabel(ts),
      cpu: avg(rows.map((m) => Number(m.cpu_usage || 0))),
      memory: avg(rows.map(memoryRate)),
      load: avg(rows.map((m) => Number(m.load1 || 0))),
      netIn: avg(rows.map((m) => Number(m.net_in || 0))),
      netOut: avg(rows.map((m) => Number(m.net_out || 0))),
    };
  });
}

function buildIdcHealth(hostStatus: HostStatus[]) {
  const byIdc = new Map<string, HostStatus[]>();
  hostStatus.forEach((host) => {
    if (!byIdc.has(host.location1)) byIdc.set(host.location1, []);
    byIdc.get(host.location1)!.push(host);
  });
  return [...byIdc.entries()].map(([idc, rows]) => ({
    idc,
    hostCount: rows.length,
    health: avg(rows.map((row) => row.health)),
    cpu: avg(rows.map((row) => row.cpu)),
    memory: avg(rows.map((row) => row.memory)),
    net: avg(rows.map((row) => row.netIn + row.netOut)),
  })).sort((a, b) => b.health - a.health);
}

function buildAlerts(hostStatus: HostStatus[], ts: number) {
  const time = tsLabel(ts);
  const alerts: DashboardFrame['alerts'] = [];
  hostStatus.forEach((host) => {
    if (host.cpu >= 76) alerts.push({ level: 'danger', time, host, msg: `${host.hostname} CPU使用率 ${host.cpu.toFixed(1)}%` });
    else if (host.cpu >= 66) alerts.push({ level: 'warning', time, host, msg: `${host.hostname} CPU负载偏高 ${host.cpu.toFixed(1)}%` });
    if (host.memory >= 65) alerts.push({ level: 'warning', time, host, msg: `${host.hostname} 内存使用率 ${host.memory.toFixed(1)}%` });
    if (host.disk >= 86) alerts.push({ level: 'danger', time: '7D', host, msg: `${host.hostname} 磁盘最高使用率 ${host.disk.toFixed(1)}%` });
  });
  return alerts.sort((a, b) => levelWeight(b.level) - levelWeight(a.level) || b.host.risk - a.host.risk).slice(0, 9);
}

function levelWeight(level: string) {
  return level === 'danger' ? 3 : level === 'warning' ? 2 : 1;
}
