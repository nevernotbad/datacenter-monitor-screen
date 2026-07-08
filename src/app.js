const FILES = {
  hosts: 'data/raw/host_detail.dat',
  mods: 'data/raw/mod_detail.dat',
  disk: 'data/raw/disk_tsar.dat',
  pref: 'data/raw/pref_tsar.dat',
};

const $ = (id) => document.getElementById(id);
const fmt = (value, digits = 1) => Number(value || 0).toFixed(digits);
const clamp = (value, min = 0, max = 100) => Math.max(min, Math.min(max, value));
const avg = (values) => values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : 0;
const sum = (values) => values.reduce((total, value) => total + value, 0);

const state = {
  raw: null,
  model: null,
  frameIndex: 0,
  paused: false,
  intervalMs: 4000,
  timer: null,
  charts: new Map(),
  resizeRaf: 0,
};

const colors = () => {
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
};

async function loadTsv(path) {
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

function parseMetricRows(rows) {
  return rows.map((row) => ({
    ts: Number(row.ts),
    hostid: row.hostid,
    type: row.type,
    mod: row.mod,
    value: Number(row.value),
    tag: row.tag,
  }));
}

function memoryRate(metrics) {
  const used = Number(metrics.mem_used || 0);
  const total = used + Number(metrics.mem_free || 0) + Number(metrics.mem_buff || 0) + Number(metrics.mem_cache || 0);
  return total ? used / total * 100 : 0;
}

function tsLabel(ts, mode = 'time') {
  const dt = new Date(ts);
  if (mode === 'date') return dt.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
  return dt.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false });
}

function buildStaticModel(raw) {
  const hosts = raw.hosts;
  const mods = raw.mods;
  const pref = raw.pref;
  const disk = raw.disk;
  const hostById = new Map(hosts.map((host) => [host.hostid, host]));

  const prefByTs = new Map();
  pref.forEach((row) => {
    if (!prefByTs.has(row.ts)) prefByTs.set(row.ts, new Map());
    const hostMap = prefByTs.get(row.ts);
    if (!hostMap.has(row.hostid)) hostMap.set(row.hostid, {});
    hostMap.get(row.hostid)[row.mod] = row.value;
  });
  const timestamps = [...prefByTs.keys()].sort((a, b) => a - b);

  const idcDistribution = countBy(hosts, (host) => host.location1).map(([name, value]) => ({ name, value }));
  const modelDistribution = countBy(hosts, (host) => host.model).map(([name, value]) => ({ name, value }));
  const metricDistribution = countBy(mods, (mod) => mod.tag).map(([name, value]) => ({ name, value }));
  const diskModel = buildDiskModel(disk, hostById);

  return { hosts, mods, prefByTs, timestamps, hostById, idcDistribution, modelDistribution, metricDistribution, diskModel };
}

function countBy(rows, getter) {
  const map = new Map();
  rows.forEach((row) => {
    const key = getter(row) || '未知';
    map.set(key, (map.get(key) || 0) + 1);
  });
  return [...map.entries()].sort((a, b) => b[1] - a[1]);
}

function buildDiskModel(diskRows, hostById) {
  const latest = Math.max(...diskRows.map((row) => row.ts));
  const cutoff = latest - 7 * 24 * 3600 * 1000;
  const util = new Map();
  const io = new Map();

  diskRows.forEach((row) => {
    if (row.ts < cutoff) return;
    const diskName = row.mod.split('_')[0];
    const key = `${row.hostid}:${diskName}`;
    if (row.tag === 'disk_util_percent') {
      if (!util.has(key)) util.set(key, { hostid: row.hostid, disk: diskName, values: [] });
      util.get(key).values.push(row.value);
    }
    if (row.tag === 'disk_rw_sectors') {
      if (!io.has(key)) io.set(key, { hostid: row.hostid, disk: diskName, read: [], write: [] });
      const target = row.mod.endsWith('_read') ? 'read' : 'write';
      io.get(key)[target].push(row.value / 2048);
    }
  });

  const utilByHost = new Map();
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

function buildFrame(index) {
  const model = state.model;
  const ts = model.timestamps[index];
  const hostMetrics = model.prefByTs.get(ts) || new Map();
  const hostStatus = model.hosts.map((host) => {
    const metrics = hostMetrics.get(host.hostid) || {};
    const cpu = Number(metrics.cpu_usage || 0);
    const memory = memoryRate(metrics);
    const load = Number(metrics.load1 || 0);
    const netIn = Number(metrics.net_in || 0);
    const netOut = Number(metrics.net_out || 0);
    const disk = Number(model.diskModel.utilByHost.get(host.hostid) || 0);
    const risk = clamp(cpu * 0.36 + memory * 0.24 + Math.min(load * 2.5, 30) * 0.18 + disk * 0.22);
    const health = clamp(100 - risk);
    return {
      ...host,
      cpu,
      memory,
      load,
      netIn,
      netOut,
      disk,
      health,
      risk,
      procTotal: Number(metrics.proc_total || 0),
    };
  });

  const trend = trendWindow(index, 24);
  const idcHealth = buildIdcHealth(hostStatus);
  const alerts = buildAlerts(hostStatus, ts);
  const avgHealth = avg(hostStatus.map((host) => host.health));
  const avgCpu = avg(hostStatus.map((host) => host.cpu));
  const avgMem = avg(hostStatus.map((host) => host.memory));
  const totalNet = sum(hostStatus.map((host) => host.netIn + host.netOut));

  return {
    ts,
    hostStatus,
    trend,
    idcHealth,
    alerts,
    kpis: [
      { label: '主机总数', value: model.hosts.length, unit: '台', trend: 'ONLINE' },
      { label: '机房数量', value: model.idcDistribution.length, unit: '个', trend: 'IDC' },
      { label: '指标字典', value: model.mods.length, unit: '项', trend: 'MOD' },
      { label: '平均健康', value: avgHealth, unit: '分', trend: avgHealth >= 75 ? '+ 稳定' : '! 关注', hot: avgHealth < 70 },
      { label: 'CPU均值', value: avgCpu, unit: '%', trend: avgCpu >= 70 ? '! 高' : '+ 正常', hot: avgCpu >= 70 },
      { label: '告警事件', value: alerts.length, unit: '条', trend: alerts.length ? '! 活跃' : '+ 无', hot: alerts.length > 0 },
    ],
    gauges: {
      health: avgHealth,
      cpu: avgCpu,
      memory: avgMem,
      net: totalNet,
    },
  };
}

function trendWindow(index, count) {
  const model = state.model;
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

function buildIdcHealth(hostStatus) {
  const byIdc = new Map();
  hostStatus.forEach((host) => {
    if (!byIdc.has(host.location1)) byIdc.set(host.location1, []);
    byIdc.get(host.location1).push(host);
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

function buildAlerts(hostStatus, ts) {
  const time = tsLabel(ts);
  const alerts = [];
  hostStatus.forEach((host) => {
    if (host.cpu >= 76) alerts.push({ level: 'danger', time, host, msg: `${host.hostname} CPU使用率 ${fmt(host.cpu)}%` });
    else if (host.cpu >= 66) alerts.push({ level: 'warning', time, host, msg: `${host.hostname} CPU负载偏高 ${fmt(host.cpu)}%` });
    if (host.memory >= 65) alerts.push({ level: 'warning', time, host, msg: `${host.hostname} 内存使用率 ${fmt(host.memory)}%` });
    if (host.disk >= 86) alerts.push({ level: 'danger', time: '7D', host, msg: `${host.hostname} 磁盘最高使用率 ${fmt(host.disk)}%` });
  });
  return alerts.sort((a, b) => levelWeight(b.level) - levelWeight(a.level) || b.host.risk - a.host.risk).slice(0, 9);
}

function levelWeight(level) {
  return level === 'danger' ? 3 : level === 'warning' ? 2 : 1;
}

function setStageScale() {
  const stage = $('stage');
  if (window.matchMedia('(max-width: 980px)').matches) {
    stage.style.removeProperty('--stage-scale');
    stage.style.removeProperty('--stage-left');
    stage.style.removeProperty('--stage-top');
    return;
  }

  const safeGap = 8;
  const availableWidth = Math.max(320, window.innerWidth - safeGap * 2);
  const availableHeight = Math.max(240, window.innerHeight - safeGap * 2);
  const scale = Math.min(availableWidth / 1920, availableHeight / 1080);
  const left = Math.max(safeGap, (window.innerWidth - 1920 * scale) / 2);
  const top = Math.max(safeGap, (window.innerHeight - 1080 * scale) / 2);

  stage.style.setProperty('--stage-scale', scale.toFixed(5));
  stage.style.setProperty('--stage-left', `${left.toFixed(2)}px`);
  stage.style.setProperty('--stage-top', `${top.toFixed(2)}px`);
}

function getChart(id) {
  const el = $(id);
  if (!window.echarts) return null;
  if (!state.charts.has(id)) state.charts.set(id, echarts.init(el, null, { renderer: 'canvas' }));
  return state.charts.get(id);
}

function setChart(id, option, fallbackRows = []) {
  const chart = getChart(id);
  if (!chart) {
    renderFallback(id, fallbackRows);
    return;
  }
  chart.setOption(option, true);
}

function baseChartOption() {
  const c = colors();
  return {
    backgroundColor: 'transparent',
    textStyle: { color: c.text, fontFamily: 'Microsoft YaHei' },
    color: [c.a, c.b, c.c, c.d, c.e],
    tooltip: {
      trigger: 'axis',
      backgroundColor: 'rgba(5,15,28,.94)',
      borderColor: c.primary,
      textStyle: { color: c.text },
    },
    legend: { textStyle: { color: c.muted }, top: 0, right: 6 },
    grid: { left: 44, right: 24, top: 42, bottom: 32 },
    xAxis: {
      axisLine: { lineStyle: { color: c.muted } },
      axisLabel: { color: c.muted },
      splitLine: { show: false },
    },
    yAxis: {
      axisLine: { lineStyle: { color: c.muted } },
      axisLabel: { color: c.muted },
      splitLine: { lineStyle: { color: 'rgba(120,180,220,.12)' } },
    },
  };
}

function render(frame) {
  renderHeader(frame);
  renderKpis(frame);
  renderCharts(frame);
  renderHostMatrix(frame.hostStatus);
  renderAlerts(frame.alerts);
  renderTicker(frame);
}

function renderHeader(frame) {
  const date = new Date(frame.ts);
  $('date-label').textContent = date.toLocaleDateString('zh-CN', { weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit' });
  $('clock-label').textContent = date.toLocaleTimeString('zh-CN', { hour12: false });
  $('timeline-label').textContent = `${tsLabel(frame.ts, 'date')} ${tsLabel(frame.ts)} / ${state.model.timestamps.length} HOURS`;
}

function renderKpis(frame) {
  $('kpi-strip').innerHTML = frame.kpis.map((item) => `
    <div class="kpi-card ${item.hot ? 'hot' : ''}">
      <div class="kpi-label">${item.label}</div>
      <div class="kpi-value">${fmt(item.value, Number.isInteger(item.value) ? 0 : 1)}<small>${item.unit}</small></div>
      <div class="kpi-trend">${item.trend}</div>
    </div>
  `).join('');
}

function renderCharts(frame) {
  const c = colors();
  const trend = frame.trend;
  const trendBase = baseChartOption();
  setChart('core-trend', {
    ...trendBase,
    tooltip: { ...trendBase.tooltip, trigger: 'axis' },
    legend: { ...trendBase.legend, data: ['CPU 平均', '内存 平均', '负载 指数'] },
    xAxis: { ...trendBase.xAxis, type: 'category', data: trend.map((row) => row.label) },
    yAxis: { ...trendBase.yAxis, type: 'value', max: 100, axisLabel: { color: c.muted, formatter: '{value}%' } },
    series: [
      lineSeries('CPU 平均', trend.map((row) => row.cpu), c.a, true),
      lineSeries('内存 平均', trend.map((row) => row.memory), c.b, true),
      lineSeries('负载 指数', trend.map((row) => clamp(row.load * 3)), c.c, false),
      { name: '警戒线', type: 'line', data: trend.map(() => 75), symbol: 'none', lineStyle: { color: c.bad, type: 'dashed', width: 1 }, tooltip: { show: false } },
    ],
  }, {
    type: 'line',
    labels: trend.map((row) => row.label),
    series: [
      { name: 'CPU', data: trend.map((row) => row.cpu), color: c.a },
      { name: '内存', data: trend.map((row) => row.memory), color: c.b },
      { name: '负载', data: trend.map((row) => clamp(row.load * 3)), color: c.c },
    ],
  });

  setChart('network-trend', {
    ...trendBase,
    legend: { ...trendBase.legend, data: ['入站', '出站'] },
    xAxis: { ...trendBase.xAxis, type: 'category', data: trend.map((row) => row.label) },
    yAxis: { ...trendBase.yAxis, type: 'value', axisLabel: { color: c.muted, formatter: '{value} MB/s' } },
    series: [
      lineSeries('入站', trend.map((row) => row.netIn), c.a, true),
      lineSeries('出站', trend.map((row) => row.netOut), c.d, true),
    ],
  }, {
    type: 'line',
    labels: trend.map((row) => row.label),
    series: [
      { name: '入站', data: trend.map((row) => row.netIn), color: c.a },
      { name: '出站', data: trend.map((row) => row.netOut), color: c.d },
    ],
  });

  setChart('idc-pie', {
    color: [c.a, c.b, c.c, c.d, c.e],
    tooltip: { trigger: 'item' },
    legend: { orient: 'vertical', right: 20, top: 'center', textStyle: { color: c.muted } },
    series: [{
      type: 'pie',
      radius: ['48%', '72%'],
      center: ['38%', '52%'],
      label: { color: c.text, formatter: '{b}\n{c}台' },
      data: state.model.idcDistribution,
    }],
  }, { type: 'donut', rows: state.model.idcDistribution });

  setChart('model-rose', {
    color: [c.a, c.b, c.c, c.d, c.e],
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie',
      roseType: 'radius',
      radius: ['18%', '72%'],
      center: ['50%', '53%'],
      label: { color: c.text, formatter: '{b}\n{c}' },
      data: state.model.modelDistribution,
    }],
  }, { type: 'rose', rows: state.model.modelDistribution });

  const riskRows = [...frame.hostStatus].sort((a, b) => b.risk - a.risk).slice(0, 10).reverse();
  setChart('host-risk', {
    ...trendBase,
    grid: { left: 70, right: 34, top: 18, bottom: 18 },
    xAxis: { ...trendBase.xAxis, type: 'value', max: 100 },
    yAxis: { ...trendBase.yAxis, type: 'category', data: riskRows.map((row) => row.hostid) },
    series: [{
      type: 'bar',
      data: riskRows.map((row) => row.risk),
      barWidth: 12,
      itemStyle: { color: c.warn },
      label: { show: true, position: 'right', color: c.text, formatter: ({ value }) => fmt(value) },
    }],
  }, { type: 'bar', rows: riskRows.map((row) => ({ name: row.hostid, value: row.risk })), color: c.warn });

  setChart('health-gauge', {
    series: [{
      type: 'gauge',
      startAngle: 210,
      endAngle: -30,
      min: 0,
      max: 100,
      radius: '92%',
      progress: { show: true, width: 18, itemStyle: { color: frame.gauges.health >= 70 ? c.good : c.warn } },
      axisLine: { lineStyle: { width: 18, color: [[1, 'rgba(120,180,220,.15)']] } },
      axisTick: { distance: -28, lineStyle: { color: c.muted } },
      splitLine: { distance: -32, length: 12, lineStyle: { color: c.muted } },
      axisLabel: { color: c.muted, distance: -14 },
      pointer: { length: '58%', itemStyle: { color: c.primary } },
      detail: { valueAnimation: true, formatter: '{value}分', color: c.good, fontSize: 34, offsetCenter: [0, '48%'] },
      data: [{ value: Number(fmt(frame.gauges.health, 1)), name: '全局健康度' }],
      title: { color: c.muted, offsetCenter: [0, '72%'] },
    }],
  }, { type: 'gauge', value: frame.gauges.health, label: '健康度', color: frame.gauges.health >= 70 ? c.good : c.warn });

  const diskRows = [...state.model.diskModel.diskTop].reverse();
  setChart('disk-top', {
    ...trendBase,
    legend: { ...trendBase.legend, data: ['读取', '写入'] },
    grid: { left: 82, right: 28, top: 34, bottom: 20 },
    xAxis: { ...trendBase.xAxis, type: 'value' },
    yAxis: { ...trendBase.yAxis, type: 'category', data: diskRows.map((row) => row.name) },
    series: [
      { name: '读取', type: 'bar', data: diskRows.map((row) => row.read), barWidth: 8, itemStyle: { color: c.a } },
      { name: '写入', type: 'bar', data: diskRows.map((row) => row.write), barWidth: 8, itemStyle: { color: c.c } },
    ],
  }, {
    type: 'bar',
    rows: diskRows.map((row) => ({ name: row.name, value: row.total })),
    color: c.c,
  });
}

function lineSeries(name, data, color, area) {
  return {
    name,
    type: 'line',
    smooth: true,
    symbol: 'circle',
    symbolSize: 5,
    data: data.map((value) => Number(fmt(value, 2))),
    lineStyle: { width: 2.4, color },
    itemStyle: { color },
    areaStyle: area ? { color: colorToArea(color) } : undefined,
  };
}

function colorToArea(color) {
  return {
    type: 'linear',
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

function renderHostMatrix(hosts) {
  $('host-matrix').innerHTML = hosts.map((host) => {
    const cls = host.risk >= 78 ? 'bad' : host.risk >= 58 ? 'warn' : '';
    return `<button type="button" class="host-cell ${cls}" title="${host.hostname} CPU ${fmt(host.cpu)}% / 内存 ${fmt(host.memory)}%">
      <span>${host.hostid.replace('host', 'H')}</span><small>${fmt(host.health, 0)}分</small>
    </button>`;
  }).join('');
}

function renderAlerts(alerts) {
  $('alert-count').textContent = `${alerts.length} EVENTS`;
  $('alert-stream').innerHTML = alerts.map((alert, index) => `
    <div class="alert-item ${alert.level}" data-index="${index}">
      <span class="alert-level">${alert.level === 'danger' ? '严重' : '警告'}</span>
      <span class="alert-msg">${alert.msg}</span>
      <span class="alert-time">${alert.time}</span>
    </div>
  `).join('');
  [...$('alert-stream').querySelectorAll('.alert-item')].forEach((el) => {
    el.addEventListener('click', () => {
      const alert = alerts[Number(el.dataset.index)];
      $('dialog-title').textContent = alert.level === 'danger' ? '严重告警' : '预警提示';
      $('dialog-body').textContent = `${alert.time} · ${alert.host.location1} · ${alert.msg}`;
      $('alert-dialog').showModal();
    });
  });
}

function renderTicker(frame) {
  const flow = [
    ['采集时间', `${tsLabel(frame.ts, 'date')} ${tsLabel(frame.ts)}`],
    ['明细总量', `${(state.raw.disk.length + state.raw.pref.length).toLocaleString()} 条`],
    ['平均健康', `${fmt(frame.gauges.health)} 分`],
    ['CPU均值', `${fmt(frame.gauges.cpu)}%`],
    ['内存均值', `${fmt(frame.gauges.memory)}%`],
    ['网络吞吐', `${fmt(frame.gauges.net / 1024)} GB/s`],
  ];
  const html = flow.map(([k, v]) => `<span>${k} <b>${v}</b></span>`).join('');
  $('ticker-track').innerHTML = html + html;
  $('refresh-state').textContent = state.paused ? 'PAUSED' : `AUTO ${Math.round(state.intervalMs / 1000)}s`;
}

function renderFallback(id, payload) {
  if (payload?.type) {
    renderCanvasFallback(id, payload);
    return;
  }
  const rows = Array.isArray(payload) ? payload : [];
  $(id).innerHTML = `<div class="fallback">${rows.slice(0, 8).map((row) => `
    <div class="fallback-row">
      <span>${row.name}</span>
      <span class="fallback-bar"><span class="fallback-fill" style="width:${clamp(row.value)}%"></span></span>
      <b>${fmt(row.value)}</b>
    </div>
  `).join('')}</div>`;
}

function renderCanvasFallback(id, payload) {
  const el = $(id);
  el.innerHTML = '<canvas class="fallback-canvas"></canvas>';
  const canvas = el.querySelector('canvas');
  const rect = el.getBoundingClientRect();
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.floor(rect.width * ratio));
  canvas.height = Math.max(1, Math.floor(rect.height * ratio));
  canvas.style.width = `${rect.width}px`;
  canvas.style.height = `${rect.height}px`;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  if (payload.type === 'line') drawFallbackLine(ctx, rect.width, rect.height, payload);
  if (payload.type === 'bar') drawFallbackBar(ctx, rect.width, rect.height, payload);
  if (payload.type === 'donut' || payload.type === 'rose') drawFallbackDonut(ctx, rect.width, rect.height, payload);
  if (payload.type === 'gauge') drawFallbackGauge(ctx, rect.width, rect.height, payload);
}

function drawFallbackLine(ctx, width, height, payload) {
  const c = colors();
  const pad = { left: 44, right: 20, top: 28, bottom: 30 };
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = 'rgba(120,180,220,.14)';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = pad.top + (height - pad.top - pad.bottom) * i / 4;
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
  }
  const max = Math.max(100, ...payload.series.flatMap((series) => series.data));
  payload.series.forEach((series, sIndex) => {
    ctx.strokeStyle = series.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    series.data.forEach((value, index) => {
      const x = pad.left + (width - pad.left - pad.right) * index / Math.max(1, series.data.length - 1);
      const y = height - pad.bottom - (height - pad.top - pad.bottom) * value / max;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.fillStyle = series.color;
    ctx.fillRect(pad.left + sIndex * 72, 8, 18, 3);
    ctx.fillStyle = c.muted;
    ctx.font = '12px Microsoft YaHei';
    ctx.fillText(series.name, pad.left + sIndex * 72 + 24, 13);
  });
}

function drawFallbackBar(ctx, width, height, payload) {
  const c = colors();
  const rows = payload.rows || [];
  const max = Math.max(...rows.map((row) => row.value), 1);
  const pad = { left: 82, right: 38, top: 14, bottom: 12 };
  const slot = (height - pad.top - pad.bottom) / Math.max(1, rows.length);
  ctx.clearRect(0, 0, width, height);
  ctx.font = '12px Microsoft YaHei';
  rows.forEach((row, index) => {
    const y = pad.top + index * slot + Math.max(2, slot * 0.18);
    const h = Math.max(8, slot * 0.52);
    ctx.fillStyle = c.muted;
    ctx.fillText(row.name, 8, y + h - 1);
    ctx.fillStyle = 'rgba(120,180,220,.14)';
    ctx.fillRect(pad.left, y, width - pad.left - pad.right, h);
    ctx.fillStyle = payload.color || c.primary;
    ctx.fillRect(pad.left, y, (width - pad.left - pad.right) * row.value / max, h);
    ctx.fillStyle = c.text;
    ctx.fillText(fmt(row.value), width - pad.right + 4, y + h - 1);
  });
}

function drawFallbackDonut(ctx, width, height, payload) {
  const c = colors();
  const rows = payload.rows || [];
  const palette = [c.a, c.b, c.c, c.d, c.e];
  const total = Math.max(sum(rows.map((row) => row.value)), 1);
  const cx = width * 0.42;
  const cy = height * 0.52;
  const baseR = Math.min(width, height) * 0.27;
  let angle = -Math.PI / 2;
  ctx.clearRect(0, 0, width, height);
  rows.forEach((row, index) => {
    const next = angle + Math.PI * 2 * row.value / total;
    const r = payload.type === 'rose' ? baseR * (0.55 + row.value / Math.max(...rows.map((v) => v.value)) * 0.45) : baseR;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.fillStyle = palette[index % palette.length];
    ctx.arc(cx, cy, r, angle, next);
    ctx.closePath();
    ctx.fill();
    angle = next;
  });
  ctx.globalCompositeOperation = 'destination-out';
  ctx.beginPath();
  ctx.arc(cx, cy, baseR * 0.48, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalCompositeOperation = 'source-over';
  ctx.font = '12px Microsoft YaHei';
  rows.slice(0, 6).forEach((row, index) => {
    const y = 28 + index * 25;
    ctx.fillStyle = palette[index % palette.length];
    ctx.fillRect(width * 0.68, y - 10, 10, 10);
    ctx.fillStyle = c.muted;
    ctx.fillText(`${row.name} ${row.value}`, width * 0.68 + 18, y);
  });
}

function drawFallbackGauge(ctx, width, height, payload) {
  const c = colors();
  const cx = width / 2;
  const cy = height * 0.78;
  const r = Math.min(width, height) * 0.36;
  const start = Math.PI * 1.08;
  const end = Math.PI * 1.92;
  const valueAngle = start + (end - start) * clamp(payload.value) / 100;
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 18;
  ctx.strokeStyle = 'rgba(120,180,220,.16)';
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, end);
  ctx.stroke();
  ctx.strokeStyle = payload.color || c.primary;
  ctx.beginPath();
  ctx.arc(cx, cy, r, start, valueAngle);
  ctx.stroke();
  ctx.fillStyle = payload.color || c.primary;
  ctx.font = '700 38px Consolas';
  ctx.textAlign = 'center';
  ctx.fillText(fmt(payload.value), cx, cy - 8);
  ctx.fillStyle = c.muted;
  ctx.font = '13px Microsoft YaHei';
  ctx.fillText(payload.label || '', cx, cy + 22);
}

function nextFrame(force = false) {
  if (!force && state.paused) return;
  state.frameIndex = (state.frameIndex + 1) % state.model.timestamps.length;
  render(buildFrame(state.frameIndex));
}

function restartTimer() {
  window.clearInterval(state.timer);
  state.timer = window.setInterval(() => nextFrame(false), state.intervalMs);
  $('refresh-state').textContent = state.paused ? 'PAUSED' : `AUTO ${Math.round(state.intervalMs / 1000)}s`;
}

function bindControls() {
  $('theme-select').addEventListener('change', (event) => {
    document.body.dataset.theme = event.target.value;
    localStorage.setItem('dc-monitor-theme', event.target.value);
    state.charts.forEach((chart) => chart.dispose());
    state.charts.clear();
    render(buildFrame(state.frameIndex));
  });
  $('refresh-btn').addEventListener('click', () => nextFrame(true));
  $('pause-btn').addEventListener('click', () => {
    state.paused = !state.paused;
    $('pause-btn').textContent = state.paused ? '播放' : '暂停';
    $('refresh-state').textContent = state.paused ? 'PAUSED' : `AUTO ${Math.round(state.intervalMs / 1000)}s`;
  });
  $('fullscreen-btn').addEventListener('click', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen();
    else document.exitFullscreen();
  });
  window.addEventListener('resize', () => {
    window.cancelAnimationFrame(state.resizeRaf);
    state.resizeRaf = window.requestAnimationFrame(() => {
      setStageScale();
      state.charts.forEach((chart) => chart.resize());
      if (!window.echarts && state.model) render(buildFrame(state.frameIndex));
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) window.clearInterval(state.timer);
    else restartTimer();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'f') $('fullscreen-btn').click();
    if (event.key.toLowerCase() === 'r') $('refresh-btn').click();
    if (event.code === 'Space') {
      event.preventDefault();
      $('pause-btn').click();
    }
  });
}

function initBackground() {
  const canvas = $('space-bg');
  if (window.THREE?.WebGLRenderer) {
    initThreeBackground(canvas);
  } else {
    initCanvasBackground(canvas);
  }
}

function initThreeBackground(canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 1, 1400);
    camera.position.z = 520;
    const geometry = new THREE.BufferGeometry();
    const vertices = [];
    for (let i = 0; i < 700; i++) {
      vertices.push((Math.random() - 0.5) * 1600, (Math.random() - 0.5) * 900, (Math.random() - 0.5) * 900);
    }
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const material = new THREE.PointsMaterial({ color: colors().primary, size: 2, transparent: true, opacity: 0.72 });
    const points = new THREE.Points(geometry, material);
    scene.add(points);
    function resize() {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    }
    function animate() {
      points.rotation.y += 0.0007;
      points.rotation.x += 0.00022;
      material.color = new THREE.Color(colors().primary);
      renderer.render(scene, camera);
      requestAnimationFrame(animate);
    }
    window.addEventListener('resize', resize);
    resize();
    animate();
  } catch {
    initCanvasBackground(canvas);
  }
}

function initCanvasBackground(canvas) {
  const ctx = canvas.getContext('2d');
  const particles = Array.from({ length: 90 }, () => ({
    x: Math.random(),
    y: Math.random(),
    v: 0.0008 + Math.random() * 0.0012,
    r: 0.8 + Math.random() * 2.2,
  }));
  function resize() {
    canvas.width = window.innerWidth * devicePixelRatio;
    canvas.height = window.innerHeight * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }
  function animate() {
    const c = colors();
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.fillStyle = c.primary;
    particles.forEach((p) => {
      p.y += p.v;
      if (p.y > 1.05) p.y = -0.05;
      ctx.globalAlpha = 0.12 + p.r / 12;
      ctx.beginPath();
      ctx.arc(p.x * window.innerWidth, p.y * window.innerHeight, p.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    requestAnimationFrame(animate);
  }
  window.addEventListener('resize', resize);
  resize();
  animate();
}

async function bootstrap() {
  try {
    setStageScale();
    const savedTheme = localStorage.getItem('dc-monitor-theme');
    if (savedTheme) {
      document.body.dataset.theme = savedTheme;
      $('theme-select').value = savedTheme;
    }
    initBackground();
    bindControls();
    const [hosts, mods, disk, pref] = await Promise.all([
      loadTsv(FILES.hosts),
      loadTsv(FILES.mods),
      loadTsv(FILES.disk).then(parseMetricRows),
      loadTsv(FILES.pref).then(parseMetricRows),
    ]);
    state.raw = { hosts, mods, disk, pref };
    state.model = buildStaticModel(state.raw);
    state.frameIndex = Math.min(23, state.model.timestamps.length - 1);
    render(buildFrame(state.frameIndex));
    restartTimer();
    $('loading').classList.add('hidden');
  } catch (error) {
    $('loading').querySelector('span').textContent = `${error.message}。请使用本地服务器打开 http://localhost:8088`;
  }
}

bootstrap();
