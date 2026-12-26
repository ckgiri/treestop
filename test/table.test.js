import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findTree, parsePs, parseStat } from '../dist/table.js';

test('reads /proc files with odd program names', () => {
  const rest = '1 1 0 -1 4194560 1 2 3 4 5 6 7 8 20 0 1 0 98765 1000 200';
  assert.deepEqual(parseStat(`42 (a) R 7 (b) S 40 ${rest}`), { running: true, parent: 40, start: '98765' });
  assert.equal(parseStat(`42 (sh) Z 40 ${rest}`).running, false);
});

test('reads the output of ps', () => {
  const table = parsePs('    1     0 Ss   Fri Dec 26 09:00:00 2026    \n  500     1 Z+   Fri Dec  6 09:00:01 2026\n\n');
  assert.deepEqual(table.get(1), { parent: 0, running: true, start: 'Fri Dec 26 09:00:00 2026' });
  assert.equal(table.get(500).running, false);
  assert.equal(table.size, 2);
});

test('finds a tree, also with a loop in the data', () => {
  const entry = (parent, running = true) => ({ parent, start: '1', running });
  const table = new Map([
    [5, entry(4)],
    [2, entry(1)],
    [3, entry(2, false)],
    [4, entry(3)],
    [9, entry(1)],
    [7, entry(8)],
    [8, entry(7)],
  ]);
  assert.deepEqual(findTree(table, [2]), [2, 4, 5]);
  assert.deepEqual(findTree(table, [7]), [7, 8]);
});
