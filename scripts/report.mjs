// Re-run both versions. Only publish results if the example is reproducible.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { scan } from '../src/scan.mjs';

const project = fileURLToPath(new URL('../fixtures/plugin-loader/', import.meta.url));
const before = await scan({ project, command: ['node', 'main.mjs'] });
const after = await scan({ project, command: ['node', 'main.mjs', '--fixed'] });
assert.equal(before.result, 'failure');
assert.equal(after.result, 'pass');
assert.deepEqual(before.rows.map(r => r.suffix), after.rows.map(r => r.suffix));
const failures = before.rows.filter(r => r.status === 'fail');
assert.ok(failures.every(r => r.reduction.suffix === '#' && r.signature.includes('ERR_MODULE_NOT_FOUND')));
assert.equal(failures.length, 3);
const esc = s => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const cell = r => r.status === 'pass' ? '<td>✓ 通过</td>' : '<td class="bad">× 失败</td>';
const rows = before.rows.map((r,i) => {
  const name = esc('project' + r.suffix).replace('#','<mark>#</mark>');
  return '<tr class="' + r.status + '"><td>' + name + '</td>' + cell(r) + cell(after.rows[i]) + '</tr>';
}).join('\n');
const html = readFileSync(new URL('./report.html.in', import.meta.url), 'utf8')
  .replace('{{runtime}}', esc(process.platform + ' · Node ' + process.version))
  .replace('{{runs}}', String(before.runs + after.runs))
  .replace('{{rows}}', rows);
const dest = process.argv[2] ?? 'report.html';
writeFileSync(dest, html);
console.log('Wrote ' + dest);
