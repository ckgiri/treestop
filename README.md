# treestop

Stops a process and all its child processes, and waits until they are gone.

[![npm version](https://img.shields.io/npm/v/treestop?color=cb3837&logo=npm)](https://www.npmjs.com/package/treestop)
[![CI](https://github.com/ckgiri/treestop/actions/workflows/ci.yml/badge.svg)](https://github.com/ckgiri/treestop/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

`child.kill()` stops one process. When that process is a shell, `npm run` or a development server, its children keep running and keep their ports. treestop stops all of them.

- It works on Windows, macOS and Linux, including Docker images without `ps`, such as Alpine.
- Processes get time to clean up. The ones that ignore the signal are killed after 5 seconds.
- It has TypeScript types and zero dependencies, and needs Node.js 20 or newer.

```sh
npm install treestop
```

## Use

```js
import { spawn } from 'node:child_process';
import { stopTree } from 'treestop';

const server = spawn('npm run dev', { shell: true });

// later
await stopTree(server);
// All processes are gone here, and the port is free again.
```

`stopTree` takes a child process or a process ID. It gives `{ found, forced }`:

- `found` is false when the process was not running.
- `forced` is true when processes were ended without a chance to clean up.

| Option       | Default     | Meaning                                                                                  |
| ------------ | ----------- | ---------------------------------------------------------------------------------------- |
| `signal`     | `'SIGTERM'` | The signal that asks the processes to end                                                |
| `forceAfter` | `5000`      | Milliseconds until the remaining processes get SIGKILL. `Infinity` waits without a limit |

It rejects when the system does not allow stopping a process.

## When your program exits

An exit handler cannot wait for a promise. `stopTreeSync` ends the tree at once:

```js
import { stopTreeSync } from 'treestop';

process.on('exit', () => stopTreeSync(server));
```

Node.js does not run exit handlers when a signal such as Ctrl+C ends the program, unless you handle that signal:

```js
process.on('SIGINT', () => process.exit(130));
```

## Command line

```sh
npx treestop 12345
npx treestop 12345 12346 --signal SIGINT --force-after 2000
```

`--signal` takes a name or a number, such as `SIGINT`, `int` or `2`. `npx treestop --help` lists all options.

To find a process ID, open the Details tab of Task Manager on Windows, or run `pgrep -fl node` on macOS and Linux.

| Exit code | Meaning                                                    |
| --------- | ---------------------------------------------------------- |
| 0         | All processes were stopped                                 |
| 1         | A process was not running, or could not be stopped         |
| 2         | Wrong usage, such as an unknown option. Nothing is stopped |

## Good to know

- Paused processes, for example after Ctrl+Z, are continued so that they can clean up before they end.
- Windows has no signal that asks a process to end, so treestop ends the tree at once with `taskkill`. The options have no effect there.
- A process is found through its parent. One whose parent ended before the call no longer belongs to the tree and keeps running.
- Docker containers started by a command are not its child processes. Stop them with `docker stop`.

## Moving from tree-kill

Change the import. The arguments stay the same:

```diff
- import kill from 'tree-kill';
+ import kill from 'treestop/tree-kill';

  kill(pid, 'SIGKILL', (error) => {});
```

Like tree-kill, this function only sends the signal and does not wait. `stopTree` does both.

In CommonJS, use `require('treestop/tree-kill').default` with Node.js 20.19, 22.12 or newer.

## License

[MIT](LICENSE)
