# Contributing to treestop

`npm install`, then `npm run check` for lint, formatting, types, tests and package checks.

- `src/table.ts` lists the processes of the system, from `/proc` on Linux and from `ps` elsewhere.
- `src/unix.ts` sends the signals and waits. `src/windows.ts` runs `taskkill`.
- `fixtures/` holds the processes that the tests start. They end by themselves after 60 seconds.

Five tests about signals are skipped on Windows. CI runs them on Linux, Alpine and macOS.

A release needs a new version in `package.json`, a section in `CHANGELOG.md`, and a tag such as `v1.0.1`. The release workflow publishes to npm.
