import test from 'node:test';
import assert from 'node:assert/strict';
import { valid, reduce } from '../src/cases.mjs';

test('suffixes stay in one portable directory component', () => {
  for (const unsafe of ['', 'x/y', 'a\\b', 'tab\t', '..', 'foo:', 'tail ', 'x'.repeat(65)]) {
    assert.equal(valid(unsafe), false, unsafe);
  }
  assert.ok(valid(' 中文🎄#'));
});
test('reducer preserves multi-character conditions and code points', async () => {
  const r = await reduce('a💡b1c', s => s.includes('💡') && s.includes('1'));
  assert.equal(r.suffix, '💡1');
  assert.ok(r.complete);
});
test('probe cap is explicit', async () => {
  assert.deepEqual(await reduce('abc', () => true, 1), { suffix: 'bc', complete: false, probes: 1 });
});
