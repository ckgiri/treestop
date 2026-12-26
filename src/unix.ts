import { setTimeout as sleep } from 'node:timers/promises';
import { findTree, readTable, readTableSync, type Table } from './table.js';

/** How long processes may take to disappear after SIGKILL. */
const KILL_WAIT = 5000;

/** The processes that belong to a tree, with their start times. */
type Members = Map<number, string>;

/** Adds new processes of the tree, and gives the members that are still running. */
function follow(members: Members, table: Table): number[] {
  const running = [...members].filter(([pid, start]) => table.get(pid)?.start === start).map(([pid]) => pid);
  const tree = findTree(table, running);
  for (const pid of tree) members.set(pid, table.get(pid)!.start);
  return tree.filter((pid) => pid !== process.pid);
}

/** Sends a signal to every process, also when one of them refuses it. */
function send(pids: number[], signal: NodeJS.Signals | number): void {
  let failure: unknown;
  for (const pid of pids) {
    try {
      process.kill(pid, signal);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') failure ??= error;
    }
  }
  if (failure) throw failure;
}

/** Ends the tree at once. Processes are paused first, so that none can start another one that gets away. */
function killNow(members: Members): void {
  const paused = new Set<number>();
  try {
    for (;;) {
      const fresh = follow(members, readTableSync()).filter((pid) => !paused.has(pid));
      if (fresh.length === 0) break;
      for (const pid of fresh) paused.add(pid);
      send(fresh, 'SIGSTOP');
    }
  } finally {
    send([...paused], 'SIGKILL');
  }
}

export interface UnixResult {
  found: boolean;
  forced: boolean;
}

function start(pid: number, table: Table): Members | undefined {
  const root = table.get(pid);
  return root?.running ? new Map([[pid, root.start]]) : undefined;
}

export async function stopUnix(pid: number, signal: NodeJS.Signals, forceAfter: number): Promise<UnixResult> {
  let table = await readTable();
  const members = start(pid, table);
  if (!members) return { found: false, forced: false };
  let forced = signal === 'SIGKILL';
  const running = follow(members, table);
  if (forced) killNow(members);
  else {
    send(running, signal);
    // A paused process, for example after Ctrl+Z, handles the signal only when it continues.
    send(running, 'SIGCONT');
  }

  let deadline = Date.now() + (forced ? KILL_WAIT : forceAfter);
  for (let delay = 10; ; delay = Math.min(delay * 1.5, 200)) {
    await sleep(Math.max(1, Math.min(delay, deadline - Date.now())));
    table = await readTable();
    const left = follow(members, table);
    if (left.length === 0) break;
    if (Date.now() < deadline) continue;
    if (forced) throw new Error(`treestop: still running after SIGKILL: ${left.join(', ')}.`);
    forced = true;
    killNow(members);
    deadline = Date.now() + KILL_WAIT;
  }
  // The own process can belong to the tree. It has to be last, or the others would stay.
  if (members.has(process.pid)) process.kill(process.pid, signal);
  return { found: true, forced };
}

export function stopUnixSync(pid: number, signal: NodeJS.Signals | number): boolean {
  const table = readTableSync();
  const members = start(pid, table);
  if (!members) return false;
  const running = follow(members, table);
  if (signal === 'SIGKILL') killNow(members);
  else send(running, signal);
  if (members.has(process.pid)) process.kill(process.pid, signal);
  return true;
}
