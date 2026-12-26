import { constants } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
import { stopUnix, stopUnixSync } from './unix.js';
import { stopWindows, stopWindowsSync } from './windows.js';

/** A process ID, or a child process from `node:child_process`. */
export type Target =
  | number
  | {
      readonly pid?: number | undefined;
      readonly exitCode?: number | null;
      readonly signalCode?: NodeJS.Signals | null;
    };

export interface StopOptions {
  /** The signal that asks the processes to end. Windows has no such signal and ends them at once. Default: `'SIGTERM'`. */
  signal?: NodeJS.Signals;
  /** Milliseconds until processes that are still running get SIGKILL. `Infinity` waits without a limit. Default: 5000. */
  forceAfter?: number;
}

export interface StopResult {
  /** False when the process was not running. */
  found: boolean;
  /** True when processes were ended without a chance to clean up. Always true on Windows. */
  forced: boolean;
}

/** Gives undefined for a child process that never started or has already ended. */
function pidOf(target: Target): number | undefined {
  let pid: unknown = target;
  if (typeof target === 'object' && target !== null) {
    // The system may have given the ID of an ended process to another program.
    if (typeof target.exitCode === 'number' || typeof target.signalCode === 'string') return undefined;
    if ('pid' in target && target.pid === undefined) return undefined;
    pid = target.pid;
  }
  // 0 and negative numbers stand for groups of processes, and 1 is the parent of all others.
  if (!Number.isSafeInteger(pid) || (pid as number) <= 1) {
    throw new TypeError('treestop: the process ID must be a whole number above 1.');
  }
  return pid as number;
}

function checkSignal(signal: NodeJS.Signals): NodeJS.Signals {
  if (!Object.hasOwn(constants.signals, signal)) throw new TypeError(`treestop: unknown signal ${String(signal)}.`);
  return signal;
}

/** Node.js learns about the end of a child process a moment later, and then sets its `exitCode` or `signalCode`. */
async function settle(target: Target): Promise<void> {
  if (typeof target !== 'object') return;
  for (let i = 0; i < 100 && target.exitCode === null && target.signalCode === null; i++) await sleep(5);
}

/** Stops a process and all processes below it. Resolves when all of them are gone. */
export async function stopTree(target: Target, options: StopOptions = {}): Promise<StopResult> {
  const pid = pidOf(target);
  const signal = checkSignal(options.signal ?? 'SIGTERM');
  const forceAfter = options.forceAfter ?? 5000;
  if (typeof forceAfter !== 'number' || !(forceAfter >= 0)) {
    throw new TypeError('treestop: forceAfter must be 0 or a positive number.');
  }
  if (pid === undefined) return { found: false, forced: false };
  let result: StopResult;
  if (process.platform === 'win32') {
    const found = await stopWindows(pid);
    result = { found, forced: found };
  } else result = await stopUnix(pid, signal, forceAfter);
  await settle(target);
  return result;
}

/**
 * Ends a process and all processes below it at once, for places that cannot wait, such as `process.on('exit')`.
 * Returns false when the process was not running.
 */
export function stopTreeSync(target: Target, options: { signal?: NodeJS.Signals } = {}): boolean {
  const pid = pidOf(target);
  const signal = checkSignal(options.signal ?? 'SIGKILL');
  if (pid === undefined) return false;
  return process.platform === 'win32' ? stopWindowsSync(pid) : stopUnixSync(pid, signal);
}
