import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const isWindows = process.platform === 'win32';
const node = fileURLToPath(new URL('node.js', import.meta.url));
const hasProc = existsSync('/proc/self/status');

export function isRunning(pid) {
  try {
    process.kill(pid, 0);
    // In a container without an init process, ended processes stay listed with the state "Z".
    // The file is missing when the process disappeared after the line above, and reading it then throws.
    return !hasProc || !/^State:\s+[ZXx]/m.test(readFileSync(`/proc/${pid}/status`, 'utf8'));
  } catch {
    return false;
  }
}

/** Starts a process with `depth` generations of 2 children each. Gives the process and all IDs. */
export async function startTree(depth = 2, mode = 'normal', options = {}) {
  const child = spawn(process.execPath, [node, String(depth), mode], {
    stdio: ['ignore', 'pipe', 'inherit'],
    ...options,
  });
  const total = 2 ** (depth + 1) - 1;
  const pids = [];
  let text = '';
  child.stdout.setEncoding('utf8');
  while (pids.length < total) {
    const [chunk] = await once(child.stdout, 'data');
    text += chunk;
    pids.splice(0, pids.length, ...[...text.matchAll(/ready (\d+)\n/g)].map((match) => Number(match[1])));
  }
  return { child, pids, output: () => text, read: child.stdout.on('data', (chunk) => (text += chunk)) };
}
