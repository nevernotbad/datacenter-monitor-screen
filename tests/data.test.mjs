import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = process.cwd();

function readTsv(relativePath) {
  const text = readFileSync(join(root, relativePath), 'utf8').trim();
  const [header, ...rows] = text.split(/\r?\n/);
  return {
    headers: header.split('\t'),
    rows: rows.map((line) => Object.fromEntries(line.split('\t').map((cell, index) => [header.split('\t')[index], cell]))),
  };
}

test('四张原始明细数据行数与字段完整', () => {
  const hosts = readTsv('data/raw/host_detail.dat');
  const mods = readTsv('data/raw/mod_detail.dat');
  const disk = readTsv('data/raw/disk_tsar.dat');
  const pref = readTsv('data/raw/pref_tsar.dat');

  assert.deepEqual(hosts.headers, ['hostid', 'hostname', 'owner', 'model', 'location1', 'location2']);
  assert.deepEqual(mods.headers, ['mod', 'type', 'desc', 'unit', 'tag']);
  assert.deepEqual(disk.headers, ['ts', 'hostid', 'type', 'mod', 'value', 'tag']);
  assert.deepEqual(pref.headers, ['ts', 'hostid', 'type', 'mod', 'value', 'tag']);

  assert.equal(hosts.rows.length, 20);
  assert.equal(mods.rows.length, 55);
  assert.equal(disk.rows.length, 12000);
  assert.equal(pref.rows.length, 67200);
});

test('性能采集数据最小时间粒度为小时，应支持天级汇总', () => {
  const pref = readTsv('data/raw/pref_tsar.dat');
  const timestamps = [...new Set(pref.rows.map((row) => Number(row.ts)))].sort((a, b) => a - b);
  const gaps = timestamps.slice(1).map((ts, index) => ts - timestamps[index]);

  assert.equal(Math.min(...gaps), 60 * 60 * 1000);
  assert.equal(Math.max(...gaps), 60 * 60 * 1000);
});
