USE datacenter_monitor;

SELECT 'host_detail' AS object_name, COUNT(*) AS row_count FROM host_detail
UNION ALL SELECT 'mod_detail', COUNT(*) FROM mod_detail
UNION ALL SELECT 'disk_tsar', COUNT(*) FROM disk_tsar
UNION ALL SELECT 'pref_tsar', COUNT(*) FROM pref_tsar
UNION ALL SELECT 'tsar_detail', COUNT(*) FROM tsar_detail
UNION ALL SELECT 'tsar_wide_detail', COUNT(*) FROM tsar_wide_detail
UNION ALL SELECT 'dc_pref_hourly_summary', COUNT(*) FROM dc_pref_hourly_summary
UNION ALL SELECT 'dc_pref_daily_summary', COUNT(*) FROM dc_pref_daily_summary
UNION ALL SELECT 'dc_disk_hourly_summary', COUNT(*) FROM dc_disk_hourly_summary
UNION ALL SELECT 'dc_disk_daily_summary', COUNT(*) FROM dc_disk_daily_summary
UNION ALL SELECT 'dc_host_latest_status', COUNT(*) FROM dc_host_latest_status
UNION ALL SELECT 'dc_idc_summary', COUNT(*) FROM dc_idc_summary
UNION ALL SELECT 'dc_disk_host_summary', COUNT(*) FROM dc_disk_host_summary
UNION ALL SELECT 'dc_alert_events', COUNT(*) FROM dc_alert_events;

SELECT
  MIN(event_time) AS min_event_time,
  MAX(event_time) AS max_event_time,
  COUNT(DISTINCT event_date) AS day_count,
  COUNT(DISTINCT event_hour) AS hour_bucket_count
FROM tsar_detail;

SELECT
  hostid,
  mod,
  MIN(sample_cnt) AS min_sample_cnt,
  MAX(sample_cnt) AS max_sample_cnt
FROM dc_disk_hourly_summary
GROUP BY hostid, mod
ORDER BY max_sample_cnt DESC
LIMIT 10;

SELECT
  dt,
  COUNT(*) AS disk_daily_metric_rows,
  SUM(hourly_sample_cnt) AS source_hourly_samples
FROM dc_disk_daily_summary
GROUP BY dt
ORDER BY dt;
