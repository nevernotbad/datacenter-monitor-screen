from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from datetime import datetime, timezone, timedelta
from pathlib import Path
from statistics import mean
from typing import Any


ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = ROOT / "data" / "raw"
OUT_DIR = ROOT / "src"
TZ = timezone(timedelta(hours=8))


def read_tsv(name: str) -> list[dict[str, str]]:
    path = RAW_DIR / name
    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file, delimiter="\t"))


def ts_to_dt(ts: int) -> datetime:
    return datetime.fromtimestamp(ts / 1000, tz=TZ)


def avg(values: list[float]) -> float:
    return round(mean(values), 2) if values else 0.0


def pct(value: float, total: float) -> str:
    return f"{(value / total * 100):.1f}%" if total else "0%"


def clamp(value: float, low: float = 0, high: float = 100) -> float:
    return max(low, min(high, value))


def write_text_safely(path: Path, text: str) -> None:
    if path.exists():
        with path.open("r+", encoding="utf-8") as file:
            file.seek(0)
            file.write(text)
            file.truncate()
    else:
        path.write_text(text, encoding="utf-8")


def load_source() -> tuple[list[dict[str, str]], list[dict[str, str]], list[dict[str, Any]], list[dict[str, Any]]]:
    hosts = read_tsv("host_detail.dat")
    mods = read_tsv("mod_detail.dat")

    def parse_metric_rows(name: str) -> list[dict[str, Any]]:
        rows: list[dict[str, Any]] = []
        for row in read_tsv(name):
            rows.append(
                {
                    "ts": int(row["ts"]),
                    "hostid": row["hostid"],
                    "type": row["type"],
                    "mod": row["mod"],
                    "value": float(row["value"]),
                    "tag": row["tag"],
                }
            )
        return rows

    return hosts, mods, parse_metric_rows("disk_tsar.dat"), parse_metric_rows("pref_tsar.dat")


def build_latest_pref(pref_rows: list[dict[str, Any]]) -> tuple[int, dict[str, dict[str, float]]]:
    latest_ts = max(row["ts"] for row in pref_rows)
    latest: dict[str, dict[str, float]] = defaultdict(dict)
    for row in pref_rows:
        if row["ts"] == latest_ts:
            latest[row["hostid"]][row["mod"]] = row["value"]
    return latest_ts, latest


def memory_rate(metrics: dict[str, float]) -> float:
    used = metrics.get("mem_used", 0.0)
    total = used + metrics.get("mem_free", 0.0) + metrics.get("mem_buff", 0.0) + metrics.get("mem_cache", 0.0)
    return round(used / total * 100, 2) if total else 0.0


def build_hourly_trend(pref_rows: list[dict[str, Any]], latest_ts: int) -> list[dict[str, Any]]:
    by_ts_host: dict[int, dict[str, dict[str, float]]] = defaultdict(lambda: defaultdict(dict))
    for row in pref_rows:
        if row["ts"] >= latest_ts - 23 * 3600 * 1000:
            by_ts_host[row["ts"]][row["hostid"]][row["mod"]] = row["value"]

    trend: list[dict[str, Any]] = []
    for ts in sorted(by_ts_host):
        host_metrics = by_ts_host[ts].values()
        cpu_values = [m["cpu_usage"] for m in host_metrics if "cpu_usage" in m]
        mem_values = [memory_rate(m) for m in host_metrics]
        net_in_values = [m["net_in"] for m in host_metrics if "net_in" in m]
        net_out_values = [m["net_out"] for m in host_metrics if "net_out" in m]
        load_values = [m["load1"] for m in host_metrics if "load1" in m]
        dt = ts_to_dt(ts)
        trend.append(
            {
                "time": dt.strftime("%m-%d %H:%M"),
                "cpu": avg(cpu_values),
                "memory": avg(mem_values),
                "netIn": avg(net_in_values),
                "netOut": avg(net_out_values),
                "load": avg(load_values),
            }
        )
    return trend


def build_disk_summary(disk_rows: list[dict[str, Any]], hosts_by_id: dict[str, dict[str, str]]) -> list[dict[str, Any]]:
    latest_ts = max(row["ts"] for row in disk_rows)
    cutoff = latest_ts - 7 * 24 * 3600 * 1000
    grouped: dict[tuple[str, str], list[float]] = defaultdict(list)
    for row in disk_rows:
        if row["tag"] == "disk_util_percent" and row["ts"] >= cutoff:
            disk_name = row["mod"].split("_")[0]
            grouped[(row["hostid"], disk_name)].append(row["value"])

    items: list[dict[str, Any]] = []
    for (hostid, disk), values in grouped.items():
        host = hosts_by_id[hostid]
        items.append(
            {
                "hostid": hostid,
                "hostname": host["hostname"],
                "idc": host["location1"],
                "disk": disk,
                "avgUtil": avg(values),
                "maxUtil": round(max(values), 2),
                "samples": len(values),
            }
        )
    return sorted(items, key=lambda item: item["maxUtil"], reverse=True)


def build_dashboard() -> dict[str, Any]:
    hosts, mods, disk_rows, pref_rows = load_source()
    hosts_by_id = {host["hostid"]: host for host in hosts}
    mod_by_id = {mod["mod"]: mod for mod in mods}
    latest_ts, latest_pref = build_latest_pref(pref_rows)
    latest_dt = ts_to_dt(latest_ts)

    host_status: list[dict[str, Any]] = []
    for host in hosts:
        metrics = latest_pref.get(host["hostid"], {})
        cpu = round(metrics.get("cpu_usage", 0.0), 2)
        mem = memory_rate(metrics)
        load1 = round(metrics.get("load1", 0.0), 2)
        net_in = round(metrics.get("net_in", 0.0), 2)
        net_out = round(metrics.get("net_out", 0.0), 2)
        score = round(clamp(100 - cpu * 0.45 - mem * 0.35 - min(load1 * 3, 25) * 0.20), 2)
        host_status.append(
            {
                "hostid": host["hostid"],
                "hostname": host["hostname"],
                "owner": host["owner"],
                "model": host["model"],
                "idc": host["location1"],
                "rack": host["location2"],
                "cpu": cpu,
                "memory": mem,
                "load1": load1,
                "netIn": net_in,
                "netOut": net_out,
                "procTotal": int(metrics.get("proc_total", 0)),
                "healthScore": score,
            }
        )

    idc_groups: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in host_status:
        idc_groups[item["idc"]].append(item)

    idc_health: list[dict[str, Any]] = []
    for idc, items in sorted(idc_groups.items()):
        score = avg([item["healthScore"] for item in items])
        idc_health.append(
            {
                "idc": idc,
                "hostCount": len(items),
                "avgCpu": avg([item["cpu"] for item in items]),
                "avgMemory": avg([item["memory"] for item in items]),
                "avgLoad": avg([item["load1"] for item in items]),
                "avgNet": avg([item["netIn"] + item["netOut"] for item in items]),
                "healthScore": score,
                "status": "健康" if score >= 70 else "关注" if score >= 55 else "高风险",
            }
        )
    idc_health.sort(key=lambda item: item["healthScore"], reverse=True)

    trend = build_hourly_trend(pref_rows, latest_ts)
    disk_summary = build_disk_summary(disk_rows, hosts_by_id)
    avg_cpu = avg([item["cpu"] for item in host_status])
    avg_memory = avg([item["memory"] for item in host_status])
    avg_load = avg([item["load1"] for item in host_status])
    total_net = round(sum(item["netIn"] + item["netOut"] for item in host_status), 2)
    avg_disk = avg([item["avgUtil"] for item in disk_summary[:20]])

    alerts: list[dict[str, Any]] = []
    for item in sorted(host_status, key=lambda host: host["cpu"], reverse=True):
        if item["cpu"] >= 75:
            alerts.append(
                {
                    "level": "danger",
                    "time": latest_dt.strftime("%H:%M"),
                    "host": item["hostname"],
                    "message": f"{item['idc']} {item['hostname']} CPU使用率达到 {item['cpu']}%",
                }
            )
        elif item["cpu"] >= 65:
            alerts.append(
                {
                    "level": "warning",
                    "time": latest_dt.strftime("%H:%M"),
                    "host": item["hostname"],
                    "message": f"{item['idc']} {item['hostname']} CPU负载偏高",
                }
            )
    for item in sorted(host_status, key=lambda host: host["memory"], reverse=True):
        if item["memory"] >= 65:
            alerts.append(
                {
                    "level": "warning",
                    "time": latest_dt.strftime("%H:%M"),
                    "host": item["hostname"],
                    "message": f"{item['idc']} {item['hostname']} 内存使用率为 {item['memory']}%",
                }
            )
    for item in disk_summary[:8]:
        if item["maxUtil"] >= 85:
            alerts.append(
                {
                    "level": "danger",
                    "time": "近7天",
                    "host": item["hostname"],
                    "message": f"{item['hostname']} {item['disk']} 磁盘最高使用率 {item['maxUtil']}%",
                }
            )
    if not alerts:
        alerts.append(
            {
                "level": "info",
                "time": latest_dt.strftime("%H:%M"),
                "host": "all",
                "message": "全部机房资源处于稳定区间",
            }
        )
    alerts = alerts[:10]

    tag_distribution: dict[str, int] = defaultdict(int)
    for mod in mods:
        tag_distribution[mod["tag"]] += 1
    metric_distribution = [
        {"name": tag, "value": count}
        for tag, count in sorted(tag_distribution.items(), key=lambda item: item[1], reverse=True)
    ]

    top_hosts = sorted(host_status, key=lambda item: item["cpu"], reverse=True)[:8]
    disk_top = disk_summary[:10]
    latest_trend = trend[-1] if trend else {"cpu": 0, "memory": 0, "netIn": 0, "netOut": 0, "load": 0}

    return {
        "title": "数据中心运行监控大屏",
        "generatedAt": datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S"),
        "latestEventTime": latest_dt.strftime("%Y-%m-%d %H:%M:%S"),
        "source": {
            "hostCount": len(hosts),
            "metricCount": len(mods),
            "diskRows": len(disk_rows),
            "prefRows": len(pref_rows),
            "rawTableCount": 4,
        },
        "kpis": [
            {"label": "主机总数", "value": len(hosts), "unit": "台", "trend": "stable"},
            {"label": "机房数量", "value": len(idc_groups), "unit": "个", "trend": "stable"},
            {"label": "平均CPU", "value": avg_cpu, "unit": "%", "trend": "up" if avg_cpu >= 60 else "stable"},
            {"label": "内存使用率", "value": avg_memory, "unit": "%", "trend": "up" if avg_memory >= 60 else "stable"},
            {"label": "活跃告警", "value": len(alerts), "unit": "条", "trend": "down" if len(alerts) <= 3 else "up"},
        ],
        "gauges": [
            {"name": "CPU", "value": avg_cpu, "unit": "%"},
            {"name": "内存", "value": avg_memory, "unit": "%"},
            {"name": "磁盘", "value": avg_disk, "unit": "%"},
            {"name": "负载", "value": round(min(avg_load * 3, 100), 2), "unit": "指数"},
        ],
        "trend": trend,
        "idcHealth": idc_health,
        "hostRanking": top_hosts,
        "diskRanking": disk_top,
        "metricDistribution": metric_distribution,
        "alerts": alerts,
        "flowItems": [
            {"label": "CPU均值", "value": f"{latest_trend['cpu']}%"},
            {"label": "内存均值", "value": f"{latest_trend['memory']}%"},
            {"label": "入站带宽", "value": f"{latest_trend['netIn']} MB/s"},
            {"label": "出站带宽", "value": f"{latest_trend['netOut']} MB/s"},
            {"label": "总带宽", "value": f"{total_net} MB/s"},
            {"label": "采集明细", "value": f"{len(disk_rows) + len(pref_rows):,} 条"},
        ],
        "metadata": {
            "timezone": "Asia/Shanghai",
            "mysqlDatabase": "datacenter_monitor",
            "rawTables": ["host_detail", "mod_detail", "disk_tsar", "pref_tsar"],
            "modSamples": {
                key: {"desc": value["desc"], "unit": value["unit"], "tag": value["tag"]}
                for key, value in list(mod_by_id.items())[:8]
            },
        },
    }


def main() -> None:
    data = build_dashboard()
    json_text = json.dumps(data, ensure_ascii=False, indent=2)
    if "--write" not in sys.argv:
        print(json_text)
        return

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    js_path = OUT_DIR / "monitor_payload.js"
    write_text_safely(js_path, "window.DC_MONITOR_DATA = " + json_text + ";\n")
    print(f"generated {js_path}")


if __name__ == "__main__":
    main()
