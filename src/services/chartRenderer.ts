import { BarChart, GaugeChart, LineChart, PieChart } from 'echarts/charts';
import { GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import { init, use, type EChartsType } from 'echarts/core';
import { CanvasRenderer } from 'echarts/renderers';
import type { EChartsOption } from 'echarts';
import type { DashboardFrame, StaticModel } from '../types/monitor';
import { clamp, colorToArea, fmt } from '../utils/format';
import { readThemeColors } from '../utils/theme';

use([BarChart, GaugeChart, GridComponent, LegendComponent, LineChart, PieChart, TooltipComponent, CanvasRenderer]);

const charts = new Map<string, EChartsType>();
type ChartOption = Record<string, unknown>;

export function disposeCharts() {
  charts.forEach((chart) => chart.dispose());
  charts.clear();
}

export function resizeCharts() {
  charts.forEach((chart) => chart.resize());
}

function getChart(id: string) {
  const el = document.getElementById(id);
  if (!el) return null;
  if (!charts.has(id)) charts.set(id, init(el, null, { renderer: 'canvas' }));
  return charts.get(id)!;
}

function setChart(id: string, option: ChartOption) {
  const chart = getChart(id);
  if (!chart) return;
  chart.setOption(option as EChartsOption, true);
}

function baseChartOption(): ChartOption {
  const c = readThemeColors();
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

export function renderCharts(frame: DashboardFrame, model: StaticModel) {
  const c = readThemeColors();
  const trend = frame.trend;
  const trendBase = baseChartOption();

  setChart('core-trend', {
    ...trendBase,
    legend: { ...(trendBase.legend as object), data: ['CPU 平均', '内存 平均', '负载 指数'] },
    xAxis: { ...(trendBase.xAxis as object), type: 'category', data: trend.map((row) => row.label) },
    yAxis: { ...(trendBase.yAxis as object), type: 'value', max: 100, axisLabel: { color: c.muted, formatter: '{value}%' } },
    series: [
      lineSeries('CPU 平均', trend.map((row) => row.cpu), c.a, true),
      lineSeries('内存 平均', trend.map((row) => row.memory), c.b, true),
      lineSeries('负载 指数', trend.map((row) => clamp(row.load * 3)), c.c, false),
      { name: '警戒线', type: 'line', data: trend.map(() => 75), symbol: 'none', lineStyle: { color: c.bad, type: 'dashed', width: 1 }, tooltip: { show: false } },
    ],
  });

  setChart('network-trend', {
    ...trendBase,
    legend: { ...(trendBase.legend as object), data: ['入站', '出站'] },
    xAxis: { ...(trendBase.xAxis as object), type: 'category', data: trend.map((row) => row.label) },
    yAxis: { ...(trendBase.yAxis as object), type: 'value', axisLabel: { color: c.muted, formatter: '{value} MB/s' } },
    series: [
      lineSeries('入站', trend.map((row) => row.netIn), c.a, true),
      lineSeries('出站', trend.map((row) => row.netOut), c.d, true),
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
      data: model.idcDistribution,
    }],
  });

  setChart('model-rose', {
    color: [c.a, c.b, c.c, c.d, c.e],
    tooltip: { trigger: 'item' },
    series: [{
      type: 'pie',
      roseType: 'radius',
      radius: ['18%', '72%'],
      center: ['50%', '53%'],
      label: { color: c.text, formatter: '{b}\n{c}' },
      data: model.modelDistribution,
    }],
  });

  const riskRows = [...frame.hostStatus].sort((a, b) => b.risk - a.risk).slice(0, 10).reverse();
  setChart('host-risk', {
    ...trendBase,
    grid: { left: 70, right: 34, top: 18, bottom: 18 },
    xAxis: { ...(trendBase.xAxis as object), type: 'value', max: 100 },
    yAxis: { ...(trendBase.yAxis as object), type: 'category', data: riskRows.map((row) => row.hostid) },
    series: [{
      type: 'bar',
      data: riskRows.map((row) => row.risk),
      barWidth: 12,
      itemStyle: { color: c.warn },
      label: { show: true, position: 'right', color: c.text, formatter: ({ value }: { value: number }) => fmt(value) },
    }],
  });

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
  });

  const diskRows = [...model.diskModel.diskTop].reverse();
  setChart('disk-top', {
    ...trendBase,
    legend: { ...(trendBase.legend as object), data: ['读取', '写入'] },
    grid: { left: 82, right: 28, top: 34, bottom: 20 },
    xAxis: { ...(trendBase.xAxis as object), type: 'value' },
    yAxis: { ...(trendBase.yAxis as object), type: 'category', data: diskRows.map((row) => row.name) },
    series: [
      { name: '读取', type: 'bar', data: diskRows.map((row) => row.read), barWidth: 8, itemStyle: { color: c.a } },
      { name: '写入', type: 'bar', data: diskRows.map((row) => row.write), barWidth: 8, itemStyle: { color: c.c } },
    ],
  });
}

function lineSeries(name: string, data: number[], color: string, area: boolean) {
  return {
    name,
    type: 'line' as const,
    smooth: true,
    symbol: 'circle',
    symbolSize: 5,
    data: data.map((value) => Number(fmt(value, 2))),
    lineStyle: { width: 2.4, color },
    itemStyle: { color },
    areaStyle: area ? { color: colorToArea(color) } : undefined,
  };
}
