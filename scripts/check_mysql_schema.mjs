import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const requiredSchemaTokens = [
  'CREATE DATABASE IF NOT EXISTS datacenter_monitor',
  'CREATE TABLE host_detail',
  'CREATE TABLE mod_detail',
  'CREATE TABLE disk_tsar',
  'CREATE TABLE pref_tsar',
  'CREATE OR REPLACE VIEW tsar_detail',
  'CREATE OR REPLACE VIEW tsar_wide_detail',
  'event_time DATETIME NOT NULL',
  'CONSTRAINT fk_disk_host',
  'CONSTRAINT fk_pref_mod',
];

const requiredSummaryTokens = [
  'CREATE TABLE dc_pref_hourly_summary',
  'CREATE TABLE dc_pref_daily_summary',
  'CREATE TABLE dc_disk_hourly_summary',
  'CREATE TABLE dc_disk_daily_summary',
  'CREATE TABLE dc_host_latest_status',
  'CREATE TABLE dc_idc_summary',
  'CREATE TABLE dc_disk_host_summary',
  'CREATE TABLE dc_alert_events',
];

function assertTokens(path, tokens) {
  const text = readFileSync(join(root, path), 'utf8');
  const missing = tokens.filter((token) => !text.includes(token));
  if (missing.length) {
    throw new Error(`${path} 缺少关键 SQL 片段: ${missing.join(', ')}`);
  }
}

assertTokens('sql/schema.sql', requiredSchemaTokens);
assertTokens('sql/refresh_summary.sql', requiredSummaryTokens);
assertTokens('sql/quality_checks.sql', ['tsar_wide_detail', 'dc_alert_events', 'dc_disk_daily_summary']);
console.log('MySQL schema quality check passed.');
