# Changelog

## Unreleased

- Paused processes, for example after Ctrl+Z, can clean up too. Before, they did not react to the signal and were killed after `forceAfter`.
- `--version` shows the version.
- `--signal` also takes numbers, such as 9, as the `kill` command does. An unknown signal is reported once.
- A wrong `--force-after` gives one error with the name of the option. Before, the error came once for each process and named the JavaScript option.
- A process ID that is given twice is handled and reported once.
- The command checks all process IDs before it stops anything. Before, `treestop 0 12345` stopped 12345 and then reported wrong usage.

## 1.0.1

- The `treestop` command rejects an empty `--signal` or `--force-after`. Before, an empty value was ignored, and a blank `--force-after` killed the processes at once.

## 1.0.0

First release.

- `stopTree` stops a process with all its children and waits until they are gone.
- `stopTreeSync` for exit handlers.
- The `treestop` command.
- `treestop/tree-kill`, which takes the same arguments as the `tree-kill` package.
