export interface HostDetail {
  hostid: string;
  hostname: string;
  owner: string;
  model: string;
  location1: string;
  location2: string;
}

export interface ModDetail {
  mod: string;
  type: 'disk' | 'pref';
  metric_desc: string;
  unit: string;
  tag: string;
}

export interface MetricRow {
  ts: number;
  hostid: string;
  type: 'disk' | 'pref';
  mod: string;
  value: number;
  tag: string;
}

export interface RawDataset {
  hosts: HostDetail[];
  mods: ModDetail[];
  disk: MetricRow[];
  pref: MetricRow[];
}

export interface HostStatus extends HostDetail {
  cpu: number;
  memory: number;
  load: number;
  netIn: number;
  netOut: number;
  disk: number;
  health: number;
  risk: number;
  procTotal: number;
}

export interface DistributionItem {
  name: string;
  value: number;
}

export interface DiskTopItem {
  name: string;
  hostid: string;
  idc: string;
  read: number;
  write: number;
  total: number;
}

export interface DiskModel {
  utilByHost: Map<string, number>;
  diskTop: DiskTopItem[];
}

export interface StaticModel {
  hosts: HostDetail[];
  mods: ModDetail[];
  prefByTs: Map<number, Map<string, Record<string, number>>>;
  timestamps: number[];
  hostById: Map<string, HostDetail>;
  idcDistribution: DistributionItem[];
  modelDistribution: DistributionItem[];
  metricDistribution: DistributionItem[];
  diskModel: DiskModel;
}

export interface TrendPoint {
  label: string;
  cpu: number;
  memory: number;
  load: number;
  netIn: number;
  netOut: number;
}

export interface IdcHealth {
  idc: string;
  hostCount: number;
  health: number;
  cpu: number;
  memory: number;
  net: number;
}

export interface AlertEvent {
  level: 'danger' | 'warning' | 'info';
  time: string;
  host: HostStatus;
  msg: string;
}

export interface KpiItem {
  label: string;
  value: number;
  unit: string;
  trend: string;
  hot?: boolean;
}

export interface DashboardFrame {
  ts: number;
  hostStatus: HostStatus[];
  trend: TrendPoint[];
  idcHealth: IdcHealth[];
  alerts: AlertEvent[];
  kpis: KpiItem[];
  gauges: {
    health: number;
    cpu: number;
    memory: number;
    net: number;
  };
}

export interface ThemeColors {
  text: string;
  muted: string;
  primary: string;
  secondary: string;
  good: string;
  warn: string;
  bad: string;
  a: string;
  b: string;
  c: string;
  d: string;
  e: string;
}
