import assert from 'node:assert/strict';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import original from 'tree-kill';
import treeKill from 'treestop/tree-kill';
import { isRunning, isWindows, startTree } from '../fixtures/tree.js';

for (const [name, kill] of [
  ['tree-kill', original],
  ['treestop/tree-kill', treeKill],
]) {
  const run = (...args) => new Promise((resolve) => kill(...args, (error) => resolve(error)));

  // tree-kill needs a ps command that Alpine does not have, and leaves the children running there.
  const skip = kill === original && existsSync('/etc/alpine-release');

  test(`${name}: stops a tree`, { skip }, async () => {
    for (const args of [[], ['SIGKILL']]) {
      const { child, pids } = await startTree(1);
      const exit = once(child, 'exit');
      assert.ok(!(await run(String(child.pid), ...args)));
      await exit;
      for (let i = 0; i < 100 && pids.some(isRunning); i++) await sleep(50);
      assert.deepEqual(pids.filter(isRunning), []);
      if (!isWindows) assert.equal(child.signalCode, args[0] ?? 'SIGTERM');
    }
  });

  test(`${name}: errors`, async () => {
    assert.throws(() => kill('abc'), /^Error: pid must be a number$/);
    assert.equal((await run('abc')).message, 'pid must be a number');
    // Only Windows reports a process that is not running.
    assert.equal((await run(2 ** 22 + 5)) instanceof Error, isWindows);
    if (isWindows) return;
    const { child } = await startTree(0);
    assert.equal((await run(child.pid, 'SIGNOPE')).code, 'ERR_UNKNOWN_SIGNAL');
    child.kill();
  });
}
