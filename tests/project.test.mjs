import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = process.cwd();
const read = (path) => readFileSync(join(root, path), 'utf8');

test('项目采用 Vue 3 渐进式工程结构且避免单文件耦合', () => {
  const pkg = JSON.parse(read('package.json'));
  const requiredScripts = ['dev', 'build', 'test', 'lint', 'quality', 'data:sync', 'mysql:check'];

  assert.equal(pkg.dependencies.vue.startsWith('^3.'), true);
  assert.ok(pkg.dependencies.pinia);
  assert.ok(pkg.dependencies.echarts);
  requiredScripts.forEach((script) => assert.ok(pkg.scripts[script], `缺少 npm script: ${script}`));

  assert.equal(existsSync(join(root, 'src/app.js')), false);
  [
    'src/main.ts',
    'src/App.vue',
    'src/stores/monitorStore.ts',
    'src/services/rawDataService.ts',
    'src/services/monitorModelService.ts',
    'src/services/chartRenderer.ts',
    'src/components/PageHeader.vue',
    'src/components/DashboardGrid.vue',
  ].forEach((path) => assert.equal(existsSync(join(root, path)), true, `缺少模块文件: ${path}`));
});

test('README、MIT 协议、质量体系说明齐全', () => {
  const readme = read('README.md');
  const license = read('LICENSE');

  ['Vue 3', 'MySQL', '移动端', '测试', '日志', 'ESLint'].forEach((keyword) => {
    assert.match(readme, new RegExp(keyword));
  });
  assert.match(license, /MIT License/);
});
