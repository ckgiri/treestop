import { execFile, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

export interface Entry {
  parent: number;
  /** Start time. The system gives a used process ID to a new process later, and this tells them apart. */
  start: string;
  /** False for a process that has ended but is still listed, because its parent has not noticed yet. */
  running: boolean;
}

/** All processes of the system by ID. */
export type Table = Map<number, Entry>;

/** Reads the content of `/proc/<pid>/stat`. */
export function parseStat(stat: string): Entry {
  // The second field is the program name in parentheses, which can hold spaces and parentheses itself.
  const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return { running: !/[ZXx]/.test(fields[0]!), parent: Number(fields[1]), start: fields[19]! };
}

/** Linux: needs no `ps`, which small Docker images do not have. */
function readProc(): Table {
  const table: Table = new Map();
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      table.set(Number(name), parseStat(readFileSync(`/proc/${name}/stat`, 'utf8')));
    } catch {
      // The process ended in the meantime.
    }
  }
  return table;
}

// BSD systems read everything after "=" as a column title, so each column needs its own "-o".
const PS_ARGS = ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'stat=', '-o', 'lstart='];
const PS_OPTIONS = { encoding: 'utf8', maxBuffer: 2 ** 26, env: { LC_ALL: 'C', TZ: 'UTC' } } as const;
const psPath = () => (existsSync('/bin/ps') ? '/bin/ps' : 'ps');

export function parsePs(output: string): Table {
  const table: Table = new Map();
  for (const line of output.split('\n')) {
    const match = /^\s*(\d+)\s+(\d+)\s+(\S+)\s+(.+?)\s*$/.exec(line);
    if (match)
      table.set(Number(match[1]), { parent: Number(match[2]), running: !match[3]!.includes('Z'), start: match[4]! });
  }
  return table;
}

const hasProc = () => process.platform !== 'darwin' && existsSync('/proc/self/stat');

export function readTableSync(): Table {
  if (hasProc()) return readProc();
  const { error, stdout, pid } = spawnSync(psPath(), PS_ARGS, PS_OPTIONS);
  if (error) throw new Error('treestop: the ps command failed.', { cause: error });
  const table = parsePs(stdout);
  table.delete(pid);
  return table;
}

export function readTable(): Promise<Table> {
  if (hasProc()) return Promise.resolve(readProc());
  return new Promise((resolve, reject) => {
    const ps = execFile(psPath(), PS_ARGS, PS_OPTIONS, (error, stdout) => {
      if (error) {
        reject(new Error('treestop: the ps command failed.', { cause: error }));
        return;
      }
      const table = parsePs(stdout);
      if (ps.pid) table.delete(ps.pid);
      resolve(table);
    });
  });
}

/** Gives the running processes below some processes, and these processes themselves. Parents come first. */
export function findTree(table: Table, roots: Iterable<number>): number[] {
  const children = new Map<number, number[]>();
  for (const [pid, { parent }] of table) {
    const siblings = children.get(parent);
    if (siblings) siblings.push(pid);
    else children.set(parent, [pid]);
  }
  // A Set also visits members that are added during the loop.
  const found = new Set(roots);
  for (const pid of found) for (const child of children.get(pid) ?? []) found.add(child);
  return [...found].filter((pid) => table.get(pid)?.running);
}
