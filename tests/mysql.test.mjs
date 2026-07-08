import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');

test('MySQL schema 定义明细表、外键、时间字段和宽表视图', () => {
  const schema = read('sql/schema.sql');
  [
    'CREATE TABLE host_detail',
    'CREATE TABLE mod_detail',
    'CREATE TABLE disk_tsar',
    'CREATE TABLE pref_tsar',
    'event_time DATETIME NOT NULL',
    'event_date DATE NOT NULL',
    'event_hour TINYINT NOT NULL',
    'CONSTRAINT fk_disk_host',
    'CONSTRAINT fk_pref_mod',
    'CREATE OR REPLACE VIEW tsar_wide_detail',
  ].forEach((token) => assert.match(schema, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
});

test('MySQL 汇总 SQL 覆盖小时、天、主机、机房与告警分析', () => {
  const summary = read('sql/refresh_summary.sql');
  [
    'CREATE TABLE dc_pref_hourly_summary',
    'CREATE TABLE dc_pref_daily_summary',
    'CREATE TABLE dc_disk_hourly_summary',
    'CREATE TABLE dc_disk_daily_summary',
    'CREATE TABLE dc_host_latest_status',
    'CREATE TABLE dc_idc_summary',
    'CREATE TABLE dc_disk_host_summary',
    'CREATE TABLE dc_alert_events',
  ].forEach((token) => assert.match(summary, new RegExp(token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))));
});
