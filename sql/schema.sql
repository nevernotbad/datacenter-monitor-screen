CREATE DATABASE IF NOT EXISTS datacenter_monitor
  DEFAULT CHARACTER SET utf8mb4
  DEFAULT COLLATE utf8mb4_0900_ai_ci;

USE datacenter_monitor;

SET FOREIGN_KEY_CHECKS = 0;
DROP VIEW IF EXISTS tsar_wide_detail;
DROP VIEW IF EXISTS tsar_detail;
DROP TABLE IF EXISTS dc_alert_events;
DROP TABLE IF EXISTS dc_disk_host_summary;
DROP TABLE IF EXISTS dc_idc_summary;
DROP TABLE IF EXISTS dc_host_latest_status;
DROP TABLE IF EXISTS dc_disk_daily_summary;
DROP TABLE IF EXISTS dc_disk_hourly_summary;
DROP TABLE IF EXISTS dc_pref_daily_summary;
DROP TABLE IF EXISTS dc_pref_hourly_summary;
DROP TABLE IF EXISTS disk_tsar;
DROP TABLE IF EXISTS pref_tsar;
DROP TABLE IF EXISTS mod_detail;
DROP TABLE IF EXISTS host_detail;
SET FOREIGN_KEY_CHECKS = 1;

CREATE TABLE host_detail (
  hostid VARCHAR(32) PRIMARY KEY COMMENT '主机ID',
  hostname VARCHAR(128) NOT NULL COMMENT '主机FQDN',
  owner VARCHAR(64) COMMENT '负责人',
  model VARCHAR(64) COMMENT '硬件型号',
  location1 VARCHAR(32) COMMENT '机房',
  location2 VARCHAR(32) COMMENT '机柜',
  KEY idx_host_location (location1, location2),
  KEY idx_host_model (model)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='主机信息明细表';

CREATE TABLE mod_detail (
  mod VARCHAR(64) PRIMARY KEY COMMENT '指标代码',
  type ENUM('disk','pref') NOT NULL COMMENT '指标类型',
  metric_desc VARCHAR(128) COMMENT '指标中文说明',
  unit VARCHAR(32) COMMENT '单位',
  tag VARCHAR(64) COMMENT '指标分类标签',
  KEY idx_mod_type_tag (type, tag)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='指标字典表';

CREATE TABLE disk_tsar (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  ts BIGINT NOT NULL COMMENT '毫秒时间戳',
  event_time DATETIME NOT NULL COMMENT '采集时间',
  event_date DATE NOT NULL COMMENT '采集日期',
  event_hour TINYINT NOT NULL COMMENT '采集小时',
  hostid VARCHAR(32) NOT NULL,
  type ENUM('disk') NOT NULL,
  mod VARCHAR(64) NOT NULL,
  value DECIMAL(18,4) NOT NULL,
  tag VARCHAR(64),
  KEY idx_disk_host_ts (hostid, ts),
  KEY idx_disk_mod_ts (mod, ts),
  KEY idx_disk_tag_ts (tag, ts),
  KEY idx_disk_date_hour (event_date, event_hour),
  CONSTRAINT fk_disk_host FOREIGN KEY (hostid) REFERENCES host_detail(hostid),
  CONSTRAINT fk_disk_mod FOREIGN KEY (mod) REFERENCES mod_detail(mod)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='磁盘监控采集明细';

CREATE TABLE pref_tsar (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  ts BIGINT NOT NULL COMMENT '毫秒时间戳',
  event_time DATETIME NOT NULL COMMENT '采集时间',
  event_date DATE NOT NULL COMMENT '采集日期',
  event_hour TINYINT NOT NULL COMMENT '采集小时',
  hostid VARCHAR(32) NOT NULL,
  type ENUM('pref') NOT NULL,
  mod VARCHAR(64) NOT NULL,
  value DECIMAL(18,4) NOT NULL,
  tag VARCHAR(64),
  KEY idx_pref_host_ts (hostid, ts),
  KEY idx_pref_mod_ts (mod, ts),
  KEY idx_pref_tag_ts (tag, ts),
  KEY idx_pref_date_hour (event_date, event_hour),
  CONSTRAINT fk_pref_host FOREIGN KEY (hostid) REFERENCES host_detail(hostid),
  CONSTRAINT fk_pref_mod FOREIGN KEY (mod) REFERENCES mod_detail(mod)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='性能监控采集明细';

CREATE OR REPLACE VIEW tsar_detail AS
SELECT
  ts,
  event_time,
  event_date,
  event_hour,
  hostid,
  type,
  mod,
  value,
  tag
FROM disk_tsar
UNION ALL
SELECT
  ts,
  event_time,
  event_date,
  event_hour,
  hostid,
  type,
  mod,
  value,
  tag
FROM pref_tsar;

CREATE OR REPLACE VIEW tsar_wide_detail AS
SELECT
  t.ts,
  t.event_time,
  t.event_date,
  t.event_hour,
  h.hostid,
  h.hostname,
  h.owner,
  h.model,
  h.location1,
  h.location2,
  t.type,
  t.mod,
  m.metric_desc,
  m.unit,
  t.tag,
  t.value
FROM tsar_detail t
JOIN host_detail h ON h.hostid = t.hostid
JOIN mod_detail m ON m.mod = t.mod;
