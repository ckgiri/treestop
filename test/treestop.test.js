import assert from 'node:assert/strict';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { after, mock, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { stopTree, stopTreeSync } from 'treestop';
import { isRunning, isWindows, startTree } from '../fixtures/tree.js';

const cwd = fileURLToPath(new URL('.', import.meta.url));
const started = [];
const start = async (...args) => {
  const tree = await startTree(...args);
  started.push(...tree.pids);
  return tree;
};
after(() => {
  for (const pid of started) if (isRunning(pid)) process.kill(pid, 'SIGKILL');
});
const running = (pids) => pids.filter(isRunning);
/** For the ways that do not wait themselves. */
async function gone(pids) {
  for (let i = 0; i < 100 && running(pids).length > 0; i++) await sleep(50);
  assert.deepEqual(running(pids), []);
}

test('all processes are gone when the promise resolves, and others stay', async () => {
  const [tree, other] = await Promise.all([start(2), start(0)]);
  assert.equal(tree.pids.length, 7);
  assert.deepEqual(await stopTree(tree.child.pid), { found: true, forced: isWindows });
  assert.deepEqual(running(tree.pids), []);
  assert.deepEqual(running(other.pids), other.pids);
  assert.equal((await stopTree(other.child)).found, true);
  assert.ok(isWindows ? other.child.exitCode !== null : other.child.signalCode === 'SIGTERM');
  assert.deepEqual(await stopTree(other.pids[0]), { found: false, forced: false });
});

test('a command in a shell', async () => {
  const child = spawn(`"${process.execPath}" ../fixtures/node.js 1 normal`, {
    cwd,
    shell: true,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let text = '';
  while (text.split('ready').length < 4) text += (await once(child.stdout, 'data'))[0];
  const pids = [...text.matchAll(/\d+/g)].map(Number);
  started.push(...pids);
  await stopTree(child);
  assert.deepEqual(running(pids), []);
});

test('processes get time to clean up', { skip: isWindows }, async () => {
  const { child, pids, output } = await start(1, 'tidy');
  assert.deepEqual(await stopTree(child), { found: true, forced: false });
  await sleep(50);
  assert.equal(output().match(/clean/g).length, pids.length);
});

test('paused processes also get time to clean up', { skip: isWindows }, async () => {
  const { child, pids, output } = await start(1, 'tidy');
  for (const pid of pids) process.kill(pid, 'SIGSTOP');
  assert.deepEqual(await stopTree(child, { forceAfter: 3000 }), { found: true, forced: false });
  await sleep(50);
  assert.equal(output().match(/clean/g).length, pids.length);
});

test('processes that ignore the signal are killed after forceAfter', { skip: isWindows }, async () => {
  const { child, pids } = await start(1, 'stubborn');
  const time = Date.now();
  assert.deepEqual(await stopTree(child, { forceAfter: 300 }), { found: true, forced: true });
  assert.ok(Date.now() - time >= 300);
  assert.deepEqual(running(pids), []);
});

test('a signal that ends them earlier', { skip: isWindows }, async () => {
  const { child } = await start(1, 'stubborn');
  assert.deepEqual(await stopTree(child, { signal: 'SIGINT', forceAfter: Infinity }), { found: true, forced: false });
  assert.equal(child.signalCode, 'SIGINT');
});

test('nothing escapes while a process keeps starting others', { skip: isWindows }, async () => {
  const mark = `treestop-${process.pid}`;
  const child = spawn('sh', ['-c', `while :; do sh -c 'sleep 30; : ${mark}' & sleep 0.005; done`], { stdio: 'ignore' });
  await sleep(300);
  await stopTree(child, { signal: 'SIGKILL' });
  const list = spawnSync('ps', process.platform === 'darwin' ? ['-Ao', 'args'] : ['-o', 'args', '-A'], {
    encoding: 'utf8',
  });
  if (list.status === 0) assert.equal(list.stdout.split('\n').filter((line) => line.includes(mark)).length, 0);
});

test(
  'a process that refuses the signal gives an error, and the others are still stopped',
  { skip: isWindows },
  async () => {
    const { child, pids } = await start(1);
    const kill = process.kill.bind(process);
    mock.method(process, 'kill', (pid, signal) => {
      if (pid === pids[0]) throw Object.assign(new Error('kill EPERM'), { code: 'EPERM' });
      return kill(pid, signal);
    });
    await assert.rejects(stopTree(child), { code: 'EPERM' });
    mock.restoreAll();
    await gone(pids.slice(1));
    await stopTree(child);
  },
);

test('stopTreeSync works in an exit handler', async () => {
  const code = `
    import { stopTreeSync } from 'treestop';
    import { startTree } from '../fixtures/tree.js';
    const { child, pids } = await startTree(1, 'stubborn');
    process.on('exit', () => console.log(JSON.stringify([pids, stopTreeSync(child)])));
    process.exit();`;
  const { stdout } = await promisify(execFile)(process.execPath, ['--input-type=module', '-e', code], { cwd });
  const [pids, found] = JSON.parse(stdout);
  assert.equal(found, true);
  await gone(pids);
  assert.equal(stopTreeSync(pids[0]), false);
});

test('a process can stop the tree that it belongs to', async () => {
  const code = `
    import { stopTree } from 'treestop';
    import { startTree } from '../fixtures/tree.js';
    const { pids } = await startTree(1);
    console.log(JSON.stringify(pids));
    await stopTree(process.pid);
    setTimeout(() => {}, 20000);`;
  const child = spawn(process.execPath, ['--input-type=module', '-e', code], {
    cwd,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let text = '';
  child.stdout.on('data', (chunk) => (text += chunk));
  const [exitCode, signal] = await once(child, 'exit');
  if (isWindows) assert.equal(exitCode, 1);
  else assert.equal(signal, 'SIGTERM');
  await gone(JSON.parse(text));
});

test('child processes that ended or never started', async () => {
  const ended = spawn(process.execPath, ['-e', '0']);
  await once(ended, 'exit');
  assert.deepEqual(await stopTree(ended), { found: false, forced: false });
  const failed = spawn('this-command-does-not-exist');
  failed.on('error', () => {});
  assert.equal(failed.pid, undefined);
  assert.deepEqual(await stopTree(failed), { found: false, forced: false });
  assert.equal(stopTreeSync(failed), false);
});

test('wrong values', async () => {
  for (const pid of [0, 1, -5, 1.5, NaN, '12', undefined, null, {}, { pid: 0 }]) {
    await assert.rejects(stopTree(pid), /process ID must be a whole number above 1/, String(pid));
    assert.throws(() => stopTreeSync(pid), TypeError);
  }
  await assert.rejects(stopTree(2 ** 22 + 5, { signal: 'SIGNOPE' }), /unknown signal SIGNOPE/);
  await assert.rejects(stopTree(2 ** 22 + 5, { forceAfter: -1 }), /forceAfter/);
});

test('command line', async () => {
  const cli = (...args) => {
    const { status, stdout, stderr } = spawnSync(process.execPath, ['../dist/cli.js', ...args], {
      cwd,
      encoding: 'utf8',
    });
    return [status, stdout + stderr];
  };
  const [a, b] = await Promise.all([start(1), start(0)]);
  const word = isWindows ? 'stopped by force' : 'stopped';
  const [status, output] = cli(String(a.child.pid), String(b.child.pid), '-s', 'int');
  assert.equal(status, 0, output);
  assert.deepEqual(output.trim().split('\n').sort(), [a, b].map((tree) => `${tree.child.pid}: ${word}`).sort());
  await gone([...a.pids, ...b.pids]);
  assert.deepEqual(cli(String(a.pids[0])), [1, `${a.pids[0]}: not running\n`]);
  assert.deepEqual(cli('99999999', '99999999'), [1, '99999999: not running\n']);
  assert.equal(cli()[0], 2);
  assert.equal(cli('abc')[0], 2);
  assert.deepEqual(cli('99999999', '0'), [2, 'treestop: 0 is not a process ID above 1.\n']);
  assert.equal(cli('99999', '--nope')[0], 2);
  assert.deepEqual(cli('99999998', '99999999', '-s', 'nope'), [2, 'treestop: unknown signal nope.\n']);
  assert.equal(cli('99999999', '-s', '999')[0], 2);
  for (const signal of ['9', 'kill', 'SIGKILL']) assert.equal(cli('99999999', '-s', signal)[0], 1);
  const message = 'treestop: --force-after must be 0 or a positive number, not "abc".\n';
  assert.deepEqual(cli('99999998', '99999999', '-f', 'abc'), [2, message]);
  for (const option of ['--signal', '--force-after']) {
    for (const value of ['', ' ']) {
      assert.deepEqual(cli('99999', `${option}=${value}`), [2, `treestop: ${option} needs a value.\n`]);
    }
  }
  assert.match(cli('--help')[1], /Usage/);
  assert.match(cli('--version')[1], /^\d+\.\d+\.\d+\n$/);
});
