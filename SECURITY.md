# Security

treestop has no dependencies and makes no network requests. It runs `taskkill` on Windows and `ps` on macOS, both without a shell. Process IDs must be whole numbers, so they cannot carry a command.

It can stop every process that your user may stop. Do not pass it process IDs that come from strangers.

Please report vulnerabilities through [GitHub's private vulnerability reporting](https://github.com/ckgiri/treestop/security/advisories/new), and not in a public issue.
