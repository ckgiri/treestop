import { stopUnixSync } from './unix.js';
import { runTaskkill } from './windows.js';

type Callback = (error?: Error) => void;

async function run(pid: number, signal: string | number): Promise<Error | undefined> {
  if (process.platform === 'win32') return runTaskkill(pid);
  try {
    stopUnixSync(pid, signal as NodeJS.Signals | number);
    return undefined;
  } catch (error) {
    return error as Error;
  }
}

/** Works like the `tree-kill` package: sends a signal to the tree, and does not wait for the processes to end. */
export default function treeKill(pid: number | string, callback?: Callback): void;
export default function treeKill(pid: number | string, signal?: string | number, callback?: Callback): void;
export default function treeKill(pid: number | string, signal?: string | number | Callback, callback?: Callback): void {
  if (typeof signal === 'function') [signal, callback] = [undefined, callback ?? signal];
  const id = parseInt(String(pid), 10);
  if (Number.isNaN(id)) {
    const error = new Error('pid must be a number');
    if (!callback) throw error;
    callback(error);
    return;
  }
  void run(id, signal ?? 'SIGTERM').then((error) => {
    // Outside of the promise, an error in the callback is reported as usual.
    setImmediate(() => {
      if (callback) callback(...(error ? [error] : []));
      else if (error && process.platform !== 'win32') throw error;
    });
  });
}
