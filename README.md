# 数据中心运行监控大屏

大数据专题作业 2：基于四张数据中心监控明细表完成数据加工、MySQL 落库、PC 端可视化大屏和移动端适配展示。

项目采用 Vue 3 渐进式技术架构，前端负责监控大屏交互和图表渲染，SQL/Python 负责原始数据入库、时间戳解析、小时/天级汇总与质量校验。仓库已提供 MIT 开源协议文件，可直接作为 GitHub 提交项目。

## 作业要求对应

| 作业要求 | 本项目实现 |
| --- | --- |
| 四张明细数据加工处理 | `data/raw/*.dat` 保存原始数据，`scripts/sync_public_data.mjs` 同步浏览器运行数据 |
| 存入 MySQL 数据库 | `sql/schema.sql` 建库建表，`scripts/import_to_mysql.py` 一键导入 |
| 开发 PC 端可视化大屏 | Vue 3 + ECharts 构建 1920×1080 指挥中心大屏 |
| 完成移动端可视化 | `src/styles.css` 提供移动端单列响应式布局 |
| 可运行结果代码 | `npm run dev` 本地运行，`npm run build` 生产构建 |
| 提交到 GitHub | SSH 远程仓库：`git@github.com:nevernotbad/datacenter-monitor-screen.git` |

## 技术栈

- Vue 3、TypeScript、Vite：前端工程化与组件化开发
- Pinia：大屏状态、主题、时间片播放控制
- ECharts：折线图、环形图、玫瑰图、柱状排行和仪表盘
- MySQL 8：明细表、维度表、事实表、统一视图和汇总表
- Python：原始 TSV 标准化、MySQL 导入、日志记录
- Node Test、ESLint、EditorConfig：测试系统与代码质量规范

## 项目结构

```text
datacenter-monitor-screen/
├─ data/raw/                  # 老师提供的四张明细数据
├─ public/data/raw/           # 运行时同步生成，不提交
├─ scripts/
│  ├─ import_to_mysql.py      # MySQL 建表、导入、汇总、质检
│  ├─ sync_public_data.mjs    # 将 data/raw 同步到 Vite public 目录
│  ├─ check_mysql_schema.mjs  # SQL 结构静态检查
│  └─ start_server.ps1        # 本地启动辅助脚本
├─ sql/
│  ├─ schema.sql              # 数据库、明细表、外键、视图
│  ├─ refresh_summary.sql     # 小时/天级汇总、状态表、告警表
│  └─ quality_checks.sql      # MySQL 导入后的行数和粒度检查
├─ src/
│  ├─ components/             # 大屏头部、KPI、图表面板、告警流等组件
│  ├─ composables/            # 舞台缩放、背景动画、快捷键
│  ├─ services/               # 数据加载、模型加工、ECharts 渲染
│  ├─ stores/                 # Pinia 监控状态
│  ├─ types/                  # TypeScript 类型
│  └─ utils/                  # 格式化、日志、主题工具
├─ tests/                     # 数据、MySQL、工程结构测试
├─ index.html
├─ package.json
└─ LICENSE
```

## 快速运行

```powershell
cd E:\dingtalk\workspace\github-projects\datacenter-monitor-screen
npm.cmd install
npm.cmd run dev
```

浏览器打开：

```text
http://127.0.0.1:8089
```

`npm.cmd run dev` 会先执行 `npm run data:sync`，把 `data/raw` 里的四张表同步到 `public/data/raw`，保证 Vite 页面可以通过 `fetch('/data/raw/...')` 读取数据。

## MySQL 导入

```powershell
cd E:\dingtalk\workspace\github-projects\datacenter-monitor-screen
py -3 .\scripts\import_to_mysql.py --mysql "E:\mysql\mysql-8.0.46-winx64\bin\mysql.exe" --user root --password 你的MySQL密码
```

如果本机没有配置 `py` 或 `python`，在当前 Codex 环境可用这个 Python：

```powershell
& "C:\Users\a\.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe" .\scripts\import_to_mysql.py --mysql "E:\mysql\mysql-8.0.46-winx64\bin\mysql.exe" --user root --password 你的MySQL密码
```

导入流程会依次执行：

1. 标准化四张 `.dat` 文件到 `data/processed/mysql_import`
2. 创建 `datacenter_monitor` 数据库
3. 导入 `host_detail`、`mod_detail`、`disk_tsar`、`pref_tsar`
4. 生成 `tsar_detail`、`tsar_wide_detail` 统一视图
5. 刷新小时汇总、天级汇总、主机最新状态、机房汇总和告警事件表
6. 执行 `sql/quality_checks.sql` 输出行数和时间粒度检查结果

导入日志写入：

```text
logs/mysql_import.log
```

## 质量检查

```powershell
npm.cmd run test
npm.cmd run lint
npm.cmd run type-check
npm.cmd run build
npm.cmd run mysql:check
```

也可以一次运行：

```powershell
npm.cmd run quality
```

测试覆盖内容：

- 四张原始数据的字段和行数
- 时间戳最小粒度是否为小时
- MySQL 明细表、外键、宽表视图、小时/天级汇总是否存在
- Vue 3 模块化结构是否完整，且不存在旧版 `src/app.js` 单文件耦合
- README、MIT 协议、测试、日志和 ESLint 质量体系是否齐全

## 大屏功能

- 6 个核心 KPI：主机总数、机房数量、指标字典、平均健康、CPU 均值、告警事件
- 9 个可视化面板：机房分布、硬件型号、风险排行、24H 核心趋势、健康仪表、主机矩阵、网络吞吐、磁盘读写、实时告警
- 三套主题：深海青蓝、琥珀暖光、云白天青
- 自动播放时间片，支持刷新、暂停/播放、全屏
- 全局前端日志：浏览器控制台和 `window.__DC_MONITOR_LOGS__`
- MySQL 导入日志：`logs/mysql_import.log`

## 常用命令

```powershell
npm.cmd run data:sync      # 同步浏览器运行数据
npm.cmd run dev            # 开发运行
npm.cmd run build          # 类型检查并构建
npm.cmd run preview        # 预览 dist
npm.cmd run test           # Node 测试
npm.cmd run lint           # ESLint 检查
npm.cmd run mysql:check    # SQL 结构静态检查
```
