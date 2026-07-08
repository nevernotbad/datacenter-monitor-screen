# 数据中心运行监控大屏

大数据专题作业 2：基于四张明细数据完成数据加工、MySQL 落库和 PC 端可视化大屏。

## 功能完成情况

- 读取 `host_detail.dat`、`mod_detail.dat`、`disk_tsar.dat`、`pref_tsar.dat` 四张明细数据。
- 提供 MySQL 建表、导入、汇总 SQL，包含原始明细表、统一视图和大屏汇总表。
- PC 端大屏展示主机总数、机房数量、平均 CPU、内存使用率、活跃告警。
- 展示最近 24 小时 CPU / 内存 / 负载趋势、机房健康排行、磁盘风险 Top10、主机负载排行、指标分类和告警列表。
- 页面带移动端自适应布局，可作为选做项展示。

## 项目结构

```text
datacenter-monitor-screen/
├─ data/raw/                 # 四张原始明细数据
├─ sql/
│  ├─ schema.sql             # MySQL 建库建表
│  └─ refresh_summary.sql    # MySQL 汇总表刷新
├─ scripts/
│  ├─ import_to_mysql.py     # 导入 MySQL 并刷新汇总
│  ├─ generate_dashboard_data.py
│  └─ start_server.ps1       # 本地启动静态服务
├─ src/
│  ├─ app.js                 # 浏览器端数据加工与图表绘制
│  └─ styles.css
└─ index.html
```

## 运行大屏

```powershell
cd E:\dingtalk\workspace\github-projects\datacenter-monitor-screen
powershell -ExecutionPolicy Bypass -File .\scripts\start_server.ps1
```

浏览器打开：

```text
http://localhost:8088
```

说明：页面通过 `fetch` 读取 `data/raw/*.dat`，所以建议用本地服务器打开，不要直接双击 `index.html`。

## 导入 MySQL

本机已检测到 MySQL 命令行路径示例：

```text
E:\mysql\mysql-8.0.46-winx64\bin\mysql.exe
```

执行导入：

```powershell
cd E:\dingtalk\workspace\github-projects\datacenter-monitor-screen
& "C:\Users\a\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" .\scripts\import_to_mysql.py --mysql "E:\mysql\mysql-8.0.46-winx64\bin\mysql.exe" --user root --password 你的MySQL密码
```

导入后会创建数据库 `datacenter_monitor`，并生成：

- `host_detail`：主机信息明细表
- `mod_detail`：指标字典表
- `disk_tsar`：磁盘监控采集明细
- `pref_tsar`：性能监控采集明细
- `tsar_detail`：统一明细视图
- `dc_pref_hourly_summary`：性能小时汇总
- `dc_pref_daily_summary`：性能天级汇总
- `dc_disk_hourly_summary`：磁盘小时汇总
- `dc_host_latest_status`：主机最新状态
- `dc_idc_summary`：机房运行汇总
- `dc_disk_host_summary`：主机磁盘风险汇总
- `dc_alert_events`：告警事件

## Git 提交

```powershell
git init
git add .
git commit -m "feat: build datacenter monitor dashboard"
```

推送到 GitHub 后，把仓库地址填写到作业统计表即可。

