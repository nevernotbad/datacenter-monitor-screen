import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const sourceDir = join(root, 'data', 'raw');
const publicDir = join(root, 'public', 'data', 'raw');
const requiredFiles = [
  'host_detail.dat',
  'mod_detail.dat',
  'disk_tsar.dat',
  'pref_tsar.dat',
];

function sameContent(source, target) {
  return existsSync(target) && readFileSync(source).equals(readFileSync(target));
}

mkdirSync(publicDir, { recursive: true });

for (const file of requiredFiles) {
  const source = join(sourceDir, file);
  const target = join(publicDir, file);
  if (!existsSync(source)) {
    throw new Error(`缺少原始数据文件: ${source}`);
  }
  if (!sameContent(source, target)) {
    copyFileSync(source, target);
  }
}

console.log(`synced ${requiredFiles.length} raw data files to ${publicDir}`);
