import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, readdirSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../bin/womm.mjs', import.meta.url));
function execute(exit, ...args) {
  const res = spawnSync(process.execPath, [cli, ...args], { encoding: 'utf8', timeout: 60000 });
  assert.ifError(res.error);
  assert.equal(res.status, exit, res.stderr + res.stdout);
  return res;
}
function project(t, code) {
  const root = mkdtempSync(join(tmpdir(), 'test-womm-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(join(root, 'main.cjs'), code);
  return root;
}
function check(dir, exit, ...options) {
  return JSON.parse(execute(exit, 'test', '--project', dir, '--json', ...options, '--', 'node', 'main.cjs').stdout);
}

test('demo reproduces the broken import and the fix', () => {
  const before = JSON.parse(execute(1, 'demo', '--case', '中文 #1🎄', '--json').stdout);
  assert.equal(before.rows[1].reduction.suffix, '#');
  assert.equal(before.control.status, 'pass');
  const after = JSON.parse(execute(0, 'demo', '--fixed', '--json').stdout);
  assert.equal(after.rows.length, 11);
  assert.ok(after.rows.every(r => r.status === 'pass'));
});
test('command runs in fresh copies, skips env files and leaves source untouched', t => {
  const dir = project(t, `
    const fs = require('node:fs');
    if (fs.existsSync('.env.local') || fs.existsSync('sentinel')) process.exit(1);
    fs.writeFileSync('sentinel', 'modified');
    fs.writeFileSync('main.cjs', 'mutated');
  `);
  writeFileSync(join(dir, '.env.local'), 'excluded');
  const before = readFileSync(join(dir, 'main.cjs'), 'utf8');
  const report = check(dir, 0, '--case', '中文', '--case', '中文');
  assert.equal(report.runs, 2);
  assert.deepEqual(readdirSync(dir).sort(), ['.env.local', 'main.cjs']);
  assert.equal(readFileSync(join(dir, 'main.cjs'), 'utf8'), before);
});
test('a broken control stops the matrix', t => {
  const report = check(project(t, 'process.exit(3)'), 2);
  assert.equal(report.result, 'baseline-failed');
  assert.equal(report.runs, 1);
});
test('different error codes cannot substitute for the original', t => {
  const dir = project(t, `
    const s = require('node:path').basename(process.cwd()).slice(7);
    if (s.includes('x') && s.includes('y')) throw Error('ERR_PAIR');
    if (s) throw Error('ERR_OTHER');
  `);
  const r = check(dir, 1, '--case', 'axby');
  assert.equal(r.rows[1].reduction.suffix, 'xy');
});
test('a failure that vanishes on repeat is inconclusive', t => {
  const dir = project(t, `
    const fs = require('node:fs');
    if (process.cwd().endsWith('projectX') && !fs.existsSync('../seen')) {
      fs.writeFileSync('../seen',''); process.exit(1);
    }
  `);
  const r = check(dir, 2, '--case', 'X');
  assert.equal(r.result, 'unstable');
  assert.equal(r.rows[1].reduction, undefined);
});
test('a timed-out control is inconclusive', t => {
  const r = check(project(t, 'setInterval(()=>{}, 5000)'), 2, '--timeout', '250');
  assert.equal(r.rows[0].status, 'timeout');
});
test('bad options and missing commands do not produce passes', t => {
  assert.match(execute(2, 'test', '--timeout', '0').stderr, /Invalid timeout/);
  assert.match(execute(2, 'demo', '--case', '../a').stderr, /Invalid/);
  assert.match(execute(2, 'test', '--project', project(t, ''), '--', 'womm-not-found-098765').stderr, /ENOENT/);
});
test('absolute links are rejected before execution', { skip: process.platform === 'win32' }, t => {
  const dir = project(t, '');
  symlinkSync(join(dir, 'main.cjs'), join(dir, 'ref'));
  assert.match(execute(2, 'test', '--project', dir, '--', 'node', 'main.cjs').stderr, /symlink/);
});
test('a timeout during reduction stops the search', t => {
  const dir = project(t, `
    if (process.cwd().endsWith('projectab')) process.exit(1);
    if (process.cwd().endsWith('projectb')) setInterval(()=>{}, 5000);
  `);
  const r = check(dir, 2, '--timeout', '1000', '--case', 'ab');
  assert.equal(r.result, 'timeout');
  assert.equal(r.runs, 4);
});
test('child sees the exact Unicode working directory and relative files', t => {
  const dir = project(t, `
    const { basename } = require('node:path');
    const name = basename(process.cwd());
    if (!['project', 'project中文🎄'].includes(name)) process.exit(1);
    if (!require('node:fs').existsSync('./main.cjs')) process.exit(2);
    if (name === 'project中文🎄') throw Error('ERR_UNICODE_REACHED');
  `);
  const report = check(dir, 1, '--no-shrink', '--case', '中文🎄');
  assert.equal(report.rows[1].signature, '1:ERR_UNICODE_REACHED');
});
