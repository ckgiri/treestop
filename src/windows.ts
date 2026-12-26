import { execFile, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** The full path works also when PATH is incomplete. */
const taskkill = () => join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
const argumentsFor = (pid: number) => ['/PID', String(pid), '/T', '/F'];

export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function failure(pid: number, reason: string): Error {
  return new Error(`treestop: Windows could not stop process ${pid}. ${reason.trim()}`.trim());
}

/** Runs taskkill, which ends the children before their parents. */
export function runTaskkill(pid: number): Promise<Error | undefined> {
  return new Promise((resolve) => {
    execFile(taskkill(), argumentsFor(pid), { windowsHide: true }, (error, _stdout, stderr) => {
      resolve(error ? failure(pid, stderr || error.message) : undefined);
    });
  });
}

export async function stopWindows(pid: number): Promise<boolean> {
  if (!isRunning(pid)) return false;
  const error = await runTaskkill(pid);
  // taskkill also reports an error when a process ended by itself in the meantime.
  for (let i = 0; isRunning(pid); i++) {
    if (i === 100) throw error ?? failure(pid, 'It is still running.');
    if (error && i === 10) throw error;
    await sleep(20);
  }
  return true;
}

export function stopWindowsSync(pid: number): boolean {
  if (!isRunning(pid)) return false;
  const { error, status, stderr } = spawnSync(taskkill(), argumentsFor(pid), { windowsHide: true, encoding: 'utf8' });
  if (error) throw failure(pid, error.message);
  if (status !== 0 && isRunning(pid)) throw failure(pid, stderr);
  return true;
}
