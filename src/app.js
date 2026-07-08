const FILES = {
  hosts: 'data/raw/host_detail.dat',
  mods: 'data/raw/mod_detail.dat',
  disk: 'data/raw/disk_tsar.dat',
  pref: 'data/raw/pref_tsar.dat',
};

const $ = (id) => document.getElementById(id);
const fmt = (value, digits = 2) => Number(value || 0).toFixed(digits);
const cnTime = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

async function loadTsv(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error(`${path} 加载失败`);
  const text = await response.text();
  const lines = text.trim().split(/\r?\n/);
  const headers = lines[0].split('\t');
  return lines.slice(1).map((line) => {
    const cells = line.split('\t');
    return Object.fromEntries(headers.map((key, index) => [key, cells[index] ?? '']));
  });
}

function memoryRate(metrics) {
  const used = Number(metrics.mem_used || 0);
  const total = used + Number(metrics.mem_free || 0) + Number(metrics.mem_buff || 0) + Number(metrics.mem_cache || 0);
  return total ? (used / total) * 100 : 0;
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function buildModel({ hosts, mods, disk, pref }) {
  const hostMap = new Map(hosts.map((host) => [host.hostid, host]));
  const latestTs = Math.max(...pref.map((row) => Number(row.ts)));
  const latestPref = new Map();

  pref.forEach((row) => {
    if (Number(row.ts) !== latestTs) return;
    if (!latestPref.has(row.hostid)) latestPref.set(row.hostid, {});
    latestPref.get(row.hostid)[row.mod] = Number(row.value);
  });

  const hostStatus = hosts.map((host) => {
    const metrics = latestPref.get(host.hostid) || {};
    const cpu = Number(metrics.cpu_usage || 0);
    const memory = memoryRate(metrics);
    const load1 = Number(metrics.load1 || 0);
    const netIn = Number(metrics.net_in || 0);
    const netOut = Number(metrics.net_out || 0);
    const healthScore = Math.max(0, Math.min(100, 100 - cpu * 0.45 - memory * 0.35 - Math.min(load1 * 3, 25) * 0.2));
    return {
      ...host,
      cpu,
      memory,
      load1,
      netIn,
      netOut,
      procTotal: Number(metrics.proc_total || 0),
      healthScore,
    };
  });

  const byIdc = new Map();
  hostStatus.forEach((host) => {
    if (!byIdc.has(host.location1)) byIdc.set(host.location1, []);
    byIdc.get(host.location1).push(host);
  });

  const idcHealth = [...byIdc.entries()]
    .map(([idc, items]) => ({
      idc,
      hostCount: items.length,
      avgCpu: average(items.map((item) => item.cpu)),
      avgMemory: average(items.map((item) => item.memory)),
      avgLoad: average(items.map((item) => item.load1)),
      avgNet: average(items.map((item) => item.netIn + item.netOut)),
      healthScore: average(items.map((item) => item.healthScore)),
    }))
    .sort((a, b) => b.healthScore - a.healthScore);

  const trendMap = new Map();
  const cutoff = latestTs - 23 * 3600 * 1000;
  pref.forEach((row) => {
    const ts = Number(row.ts);
    if (ts < cutoff) return;
    const key = `${ts}:${row.hostid}`;
    if (!trendMap.has(key)) trendMap.set(key, { ts, hostid: row.hostid });
    trendMap.get(key)[row.mod] = Number(row.value);
  });

  const byTs = new Map();
  trendMap.forEach((metrics) => {
    if (!byTs.has(metrics.ts)) byTs.set(metrics.ts, []);
    byTs.get(metrics.ts).push(metrics);
  });

  const trend = [...byTs.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([ts, items]) => ({
      time: cnTime.format(new Date(ts)).replace('/', '-'),
      cpu: average(items.map((item) => Number(item.cpu_usage || 0))),
      memory: average(items.map(memoryRate)),
      load: average(items.map((item) => Number(item.load1 || 0))),
      netIn: average(items.map((item) => Number(item.net_in || 0))),
      netOut: average(items.map((item) => Number(item.net_out || 0))),
    }));

  const diskLatestTs = Math.max(...disk.map((row) => Number(row.ts)));
  const diskCutoff = diskLatestTs - 7 * 24 * 3600 * 1000;
  const diskGroup = new Map();
  disk.forEach((row) => {
    if (row.tag !== 'disk_util_percent' || Number(row.ts) < diskCutoff) return;
    const diskName = row.mod.split('_')[0];
    const key = `${row.hostid}:${diskName}`;
    if (!diskGroup.has(key)) diskGroup.set(key, { hostid: row.hostid, disk: diskName, values: [] });
    diskGroup.get(key).values.push(Number(row.value));
  });
  const diskRanking = [...diskGroup.values()]
    .map((item) => ({
      ...item,
      host: hostMap.get(item.hostid),
      avgUtil: average(item.values),
      maxUtil: Math.max(...item.values),
    }))
    .sort((a, b) => b.maxUtil - a.maxUtil)
    .slice(0, 10);

  const tagCount = new Map();
  mods.forEach((mod) => tagCount.set(mod.tag, (tagCount.get(mod.tag) || 0) + 1));
  const metricDistribution = [...tagCount.entries()]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const avgCpu = average(hostStatus.map((host) => host.cpu));
  const avgMemory = average(hostStatus.map((host) => host.memory));
  const avgLoad = average(hostStatus.map((host) => host.load1));
  const avgDisk = average(diskRanking.map((item) => item.avgUtil));

  const alerts = [];
  hostStatus
    .filter((host) => host.cpu >= 65)
    .sort((a, b) => b.cpu - a.cpu)
    .forEach((host) => alerts.push({
      level: host.cpu >= 75 ? 'danger' : 'warning',
      time: cnTime.format(new Date(latestTs)).slice(-5),
      message: `${host.location1} ${host.hostname} CPU使用率 ${fmt(host.cpu)}%`,
    }));
  hostStatus
    .filter((host) => host.memory >= 65)
    .sort((a, b) => b.memory - a.memory)
    .forEach((host) => alerts.push({
      level: 'warning',
      time: cnTime.format(new Date(latestTs)).slice(-5),
      message: `${host.location1} ${host.hostname} 内存使用率 ${fmt(host.memory)}%`,
    }));
  diskRanking
    .filter((item) => item.maxUtil >= 85)
    .forEach((item) => alerts.push({
      level: 'danger',
      time: '近7天',
      message: `${item.host.hostname} ${item.disk} 磁盘最高使用率 ${fmt(item.maxUtil)}%`,
    }));
  if (!alerts.length) alerts.push({ level: 'info', time: '当前', message: '全部机房运行指标处于稳定区间' });

  return {
    latestTs,
    counts: { hosts: hosts.length, mods: mods.length, disk: disk.length, pref: pref.length },
    kpis: [
      ['主机总数', hosts.length, '台'],
      ['机房数量', byIdc.size, '个'],
      ['平均CPU', avgCpu, '%'],
      ['内存使用率', avgMemory, '%'],
      ['活跃告警', alerts.length, '条'],
    ],
    gauges: [
      ['CPU', avgCpu, '%'],
      ['内存', avgMemory, '%'],
      ['磁盘', avgDisk, '%'],
      ['负载', Math.min(avgLoad * 3, 100), '指数'],
    ],
    idcHealth,
    trend,
    hostRanking: hostStatus.sort((a, b) => b.cpu - a.cpu).slice(0, 8),
    diskRanking,
    metricDistribution,
    alerts: alerts.slice(0, 9),
    flow: [
      ['明细总量', `${(disk.length + pref.length).toLocaleString()} 条`],
      ['磁盘采样', `${disk.length.toLocaleString()} 条`],
      ['性能采样', `${pref.length.toLocaleString()} 条`],
      ['指标字典', `${mods.length} 项`],
      ['入站带宽', `${fmt(average(hostStatus.map((host) => host.netIn)))} MB/s`],
      ['出站带宽', `${fmt(average(hostStatus.map((host) => host.netOut)))} MB/s`],
    ],
  };
}

function renderKpis(model) {
  $('kpi-grid').innerHTML = model.kpis.map(([label, value, unit]) => `
    <div class="kpi-card">
      <div class="kpi-label">${label}</div>
      <div class="kpi-value">${typeof value === 'number' ? fmt(value, Number.isInteger(value) ? 0 : 2) : value}<small>${unit}</small></div>
    </div>
  `).join('');
}

function renderLists(model) {
  $('latest-time').textContent = `最新采集 ${new Date(model.latestTs).toLocaleString('zh-CN', { hour12: false })}`;
  $('source-count').textContent = `${model.counts.hosts}台主机 / ${model.counts.mods}项指标`;

  $('idc-health').innerHTML = model.idcHealth.map((item) => `
    <div class="idc-item">
      <span>${item.idc}</span>
      <span class="bar-track"><span class="bar-fill" style="width:${Math.max(8, item.healthScore)}%"></span></span>
      <span class="idc-score">${fmt(item.healthScore)}</span>
    </div>
  `).join('');

  $('host-table').innerHTML = `
    <div class="host-row head"><span>#</span><span>主机</span><span>CPU</span><span>内存</span><span>机房</span></div>
    ${model.hostRanking.map((host, index) => `
      <div class="host-row">
        <span class="rank">${index + 1}</span>
        <span>${host.hostname}</span>
        <span class="number">${fmt(host.cpu)}%</span>
        <span class="number">${fmt(host.memory)}%</span>
        <span>${host.location1}</span>
      </div>
    `).join('')}
  `;

  $('alert-list').innerHTML = model.alerts.map((alert) => `
    <div class="alert-item ${alert.level}">
      <span class="alert-level">${alert.level === 'danger' ? '严重' : alert.level === 'warning' ? '警告' : '信息'}</span>
      <span>
        <div class="alert-msg">${alert.message}</div>
        <div class="alert-time">${alert.time}</div>
      </span>
    </div>
  `).join('');

  $('flow-list').innerHTML = model.flow.map(([label, value]) => `
    <div class="flow-item">
      <div class="flow-label">${label}</div>
      <div class="flow-value">${value}</div>
    </div>
  `).join('');

  $('gauge-grid').innerHTML = model.gauges.map((gauge, index) => `
    <div class="gauge-card">
      <canvas id="gauge-${index}" width="170" height="110"></canvas>
      <div class="gauge-name">${gauge[0]} ${fmt(gauge[1])}${gauge[2]}</div>
    </div>
  `).join('');
}

function setupCanvas(canvas) {
  const ratio = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}

function drawLineChart(canvas, series) {
  const { ctx, width, height } = setupCanvas(canvas);
  const pad = { l: 42, r: 18, t: 18, b: 34 };
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(95,180,255,.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + (height - pad.t - pad.b) * i / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(width - pad.r, y); ctx.stroke();
  }
  const configs = [
    ['cpu', '#35d6ff', 'CPU'],
    ['memory', '#4ade80', '内存'],
    ['load', '#f8c35a', '负载'],
  ];
  configs.forEach(([key, color]) => {
    const values = series.map((item) => item[key]);
    const max = Math.max(100, ...values);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    values.forEach((value, index) => {
      const x = pad.l + (width - pad.l - pad.r) * index / Math.max(1, values.length - 1);
      const y = height - pad.b - (height - pad.t - pad.b) * value / max;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
  ctx.font = '12px Microsoft YaHei';
  configs.forEach(([_, color, label], i) => {
    ctx.fillStyle = color;
    ctx.fillRect(pad.l + i * 72, 6, 18, 3);
    ctx.fillStyle = '#86a0bf';
    ctx.fillText(label, pad.l + i * 72 + 24, 11);
  });
}

function drawBarChart(canvas, items, labelKey, valueKey, color = '#35d6ff') {
  const { ctx, width, height } = setupCanvas(canvas);
  const pad = { l: 96, r: 18, t: 10, b: 12 };
  const max = Math.max(...items.map((item) => item[valueKey]), 1);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '12px Microsoft YaHei';
  items.forEach((item, index) => {
    const y = pad.t + index * ((height - pad.t - pad.b) / items.length);
    const h = Math.max(8, (height - pad.t - pad.b) / items.length - 7);
    const v = item[valueKey];
    ctx.fillStyle = '#86a0bf';
    ctx.fillText(item[labelKey], 4, y + h - 1);
    ctx.fillStyle = 'rgba(95,180,255,.11)';
    ctx.fillRect(pad.l, y, width - pad.l - pad.r, h);
    ctx.fillStyle = color;
    ctx.fillRect(pad.l, y, (width - pad.l - pad.r) * v / max, h);
    ctx.fillStyle = '#e7f0ff';
    ctx.fillText(fmt(v), width - pad.r - 42, y + h - 1);
  });
}

function drawGauge(canvas, value, color) {
  const { ctx, width, height } = setupCanvas(canvas);
  const cx = width / 2;
  const cy = height * 0.84;
  const r = Math.min(width * 0.38, height * 0.72);
  const start = Math.PI;
  const end = Math.PI * 2;
  const current = start + (end - start) * Math.min(100, value) / 100;
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 11;
  ctx.strokeStyle = 'rgba(95,180,255,.14)';
  ctx.beginPath(); ctx.arc(cx, cy, r, start, end); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath(); ctx.arc(cx, cy, r, start, current); ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '700 22px Consolas';
  ctx.textAlign = 'center';
  ctx.fillText(fmt(value), cx, cy - 18);
}

function drawMetricDonut(canvas, items) {
  const { ctx, width, height } = setupCanvas(canvas);
  const total = items.reduce((sum, item) => sum + item.value, 0);
  const colors = ['#35d6ff', '#4ade80', '#f8c35a', '#a78bfa', '#fb7185', '#67e8f9', '#c4b5fd', '#fda4af'];
  const cx = width * 0.33;
  const cy = height * 0.52;
  const r = Math.min(width, height) * 0.29;
  let angle = -Math.PI / 2;
  ctx.clearRect(0, 0, width, height);
  items.forEach((item, index) => {
    const next = angle + Math.PI * 2 * item.value / total;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.fillStyle = colors[index % colors.length];
    ctx.arc(cx, cy, r, angle, next);
    ctx.closePath();
    ctx.fill();
    angle = next;
  });
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath(); ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2); ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = '12px Microsoft YaHei';
  items.slice(0, 6).forEach((item, index) => {
    const y = 24 + index * 24;
    ctx.fillStyle = colors[index % colors.length];
    ctx.fillRect(width * 0.62, y - 9, 10, 10);
    ctx.fillStyle = '#86a0bf';
    ctx.fillText(item.name.replace('_', ' '), width * 0.62 + 18, y);
  });
}

function renderCharts(model) {
  drawLineChart($('trend-chart'), model.trend);
  drawBarChart($('disk-chart'), model.diskRanking.map((item) => ({
    name: `${item.hostid}-${item.disk}`,
    value: item.maxUtil,
  })), 'name', 'value', '#fb7185');
  drawMetricDonut($('metric-chart'), model.metricDistribution);
  model.gauges.forEach((gauge, index) => drawGauge($(`gauge-${index}`), gauge[1], ['#35d6ff', '#4ade80', '#fb7185', '#f8c35a'][index]));
}

async function main() {
  try {
    const [hosts, mods, disk, pref] = await Promise.all([
      loadTsv(FILES.hosts),
      loadTsv(FILES.mods),
      loadTsv(FILES.disk),
      loadTsv(FILES.pref),
    ]);
    const model = buildModel({ hosts, mods, disk, pref });
    renderKpis(model);
    renderLists(model);
    renderCharts(model);
    $('loading').classList.add('hidden');
    setInterval(() => { $('clock').textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false }); }, 1000);
    window.addEventListener('resize', () => renderCharts(model));
  } catch (error) {
    $('loading').textContent = `${error.message}，请使用本地服务器启动项目`;
  }
}

main();

