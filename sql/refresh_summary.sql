USE datacenter_monitor;

DROP TABLE IF EXISTS dc_alert_events;
DROP TABLE IF EXISTS dc_disk_host_summary;
DROP TABLE IF EXISTS dc_idc_summary;
DROP TABLE IF EXISTS dc_host_latest_status;
DROP TABLE IF EXISTS dc_disk_daily_summary;
DROP TABLE IF EXISTS dc_disk_hourly_summary;
DROP TABLE IF EXISTS dc_pref_daily_summary;
DROP TABLE IF EXISTS dc_pref_hourly_summary;

CREATE TABLE dc_pref_hourly_summary AS
SELECT
  event_date AS dt,
  event_hour AS hour_of_day,
  hostid,
  mod,
  ROUND(AVG(value), 2) AS avg_value,
  ROUND(MAX(value), 2) AS max_value,
  ROUND(MIN(value), 2) AS min_value,
  COUNT(*) AS sample_cnt
FROM pref_tsar
GROUP BY event_date, event_hour, hostid, mod;

ALTER TABLE dc_pref_hourly_summary
  ADD KEY idx_pref_hour_host_mod (dt, hour_of_day, hostid, mod);

CREATE TABLE dc_pref_daily_summary AS
SELECT
  event_date AS dt,
  hostid,
  mod,
  ROUND(AVG(value), 2) AS avg_value,
  ROUND(MAX(value), 2) AS max_value,
  ROUND(MIN(value), 2) AS min_value,
  COUNT(*) AS hourly_sample_cnt
FROM pref_tsar
GROUP BY event_date, hostid, mod;

ALTER TABLE dc_pref_daily_summary
  ADD KEY idx_pref_day_host_mod (dt, hostid, mod);

CREATE TABLE dc_disk_hourly_summary AS
SELECT
  event_date AS dt,
  event_hour AS hour_of_day,
  hostid,
  mod,
  ROUND(AVG(value), 2) AS avg_value,
  ROUND(MAX(value), 2) AS max_value,
  ROUND(MIN(value), 2) AS min_value,
  COUNT(*) AS sample_cnt
FROM disk_tsar
GROUP BY event_date, event_hour, hostid, mod;

ALTER TABLE dc_disk_hourly_summary
  ADD KEY idx_disk_hour_host_mod (dt, hour_of_day, hostid, mod);

CREATE TABLE dc_disk_daily_summary AS
SELECT
  event_date AS dt,
  hostid,
  mod,
  ROUND(AVG(value), 2) AS avg_value,
  ROUND(MAX(value), 2) AS max_value,
  ROUND(MIN(value), 2) AS min_value,
  COUNT(*) AS hourly_sample_cnt
FROM disk_tsar
GROUP BY event_date, hostid, mod;

ALTER TABLE dc_disk_daily_summary
  ADD KEY idx_disk_day_host_mod (dt, hostid, mod);

CREATE TABLE dc_host_latest_status AS
SELECT
  h.hostid,
  h.hostname,
  h.owner,
  h.model,
  h.location1,
  h.location2,
  ROUND(MAX(CASE WHEN p.mod = 'cpu_usage' THEN p.value END), 2) AS cpu_usage,
  ROUND(
    100 * MAX(CASE WHEN p.mod = 'mem_used' THEN p.value END) /
    NULLIF(
      MAX(CASE WHEN p.mod = 'mem_used' THEN p.value END)
      + MAX(CASE WHEN p.mod = 'mem_free' THEN p.value END)
      + MAX(CASE WHEN p.mod = 'mem_buff' THEN p.value END)
      + MAX(CASE WHEN p.mod = 'mem_cache' THEN p.value END),
      0
    ),
    2
  ) AS mem_usage_rate,
  ROUND(MAX(CASE WHEN p.mod = 'net_in' THEN p.value END), 2) AS net_in,
  ROUND(MAX(CASE WHEN p.mod = 'net_out' THEN p.value END), 2) AS net_out,
  ROUND(MAX(CASE WHEN p.mod = 'load1' THEN p.value END), 2) AS load1,
  ROUND(MAX(CASE WHEN p.mod = 'proc_total' THEN p.value END), 2) AS proc_total,
  MAX(p.ts) AS latest_ts
FROM host_detail h
LEFT JOIN pref_tsar p
  ON p.hostid = h.hostid
 AND p.ts = (SELECT MAX(ts) FROM pref_tsar)
GROUP BY h.hostid, h.hostname, h.owner, h.model, h.location1, h.location2;

ALTER TABLE dc_host_latest_status
  ADD PRIMARY KEY (hostid),
  ADD KEY idx_latest_location (location1);

CREATE TABLE dc_idc_summary AS
SELECT
  location1 AS idc_name,
  COUNT(*) AS host_count,
  ROUND(AVG(cpu_usage), 2) AS avg_cpu_usage,
  ROUND(AVG(mem_usage_rate), 2) AS avg_mem_usage,
  ROUND(AVG(net_in + net_out), 2) AS avg_net_total,
  ROUND(AVG(load1), 2) AS avg_load1,
  ROUND(100 - AVG(cpu_usage) * 0.45 - AVG(mem_usage_rate) * 0.35 - LEAST(AVG(load1) * 3, 25) * 0.20, 2) AS health_score
FROM dc_host_latest_status
GROUP BY location1;

ALTER TABLE dc_idc_summary
  ADD KEY idx_idc_health (health_score);

CREATE TABLE dc_disk_host_summary AS
SELECT
  h.hostid,
  h.hostname,
  h.location1,
  ROUND(AVG(d.value), 2) AS avg_disk_util,
  ROUND(MAX(d.value), 2) AS max_disk_util,
  COUNT(*) AS sample_cnt
FROM disk_tsar d
JOIN host_detail h ON h.hostid = d.hostid
WHERE d.tag = 'disk_util_percent'
  AND d.ts >= (SELECT MAX(ts) - 7 * 24 * 3600 * 1000 FROM disk_tsar)
GROUP BY h.hostid, h.hostname, h.location1;

ALTER TABLE dc_disk_host_summary
  ADD PRIMARY KEY (hostid),
  ADD KEY idx_disk_util (max_disk_util);

CREATE TABLE dc_alert_events AS
SELECT
  ROW_NUMBER() OVER (ORDER BY severity_rank DESC, metric_value DESC) AS alert_id,
  alert_level,
  hostid,
  hostname,
  location1,
  metric_name,
  metric_value,
  message
FROM (
  SELECT 3 AS severity_rank, 'danger' AS alert_level, hostid, hostname, location1,
         'CPU使用率' AS metric_name, cpu_usage AS metric_value,
         CONCAT(hostname, ' CPU使用率达到 ', cpu_usage, '%') AS message
  FROM dc_host_latest_status
  WHERE cpu_usage >= 75
  UNION ALL
  SELECT 2, 'warning', hostid, hostname, location1,
         '内存使用率', mem_usage_rate,
         CONCAT(hostname, ' 内存使用率达到 ', mem_usage_rate, '%')
  FROM dc_host_latest_status
  WHERE mem_usage_rate >= 65
  UNION ALL
  SELECT 2, 'warning', hostid, hostname, location1,
         '1分钟负载', load1,
         CONCAT(hostname, ' 1分钟平均负载为 ', load1)
  FROM dc_host_latest_status
  WHERE load1 >= 25
  UNION ALL
  SELECT 3, 'danger', hostid, hostname, location1,
         '磁盘最高使用率', max_disk_util,
         CONCAT(hostname, ' 磁盘最高使用率达到 ', max_disk_util, '%')
  FROM dc_disk_host_summary
  WHERE max_disk_util >= 85
) alerts;

ALTER TABLE dc_alert_events
  ADD PRIMARY KEY (alert_id),
  ADD KEY idx_alert_level (alert_level);
