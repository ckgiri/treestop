# Changelog

## Unreleased

- The `treestop` command rejects an empty `--signal` or `--force-after`. Before, an empty value was ignored, and a blank `--force-after` killed the processes at once.

## 1.0.0

First release.

- `stopTree` stops a process with all its children and waits until they are gone.
- `stopTreeSync` for exit handlers.
- The `treestop` command.
- `treestop/tree-kill`, which takes the same arguments as the `tree-kill` package.
