#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { constants } from 'node:os';
import { parseArgs } from 'node:util';
import { stopTree, type StopOptions } from './index.js';

const HELP = `Usage: treestop <pid...> [options]

Stops processes and all their child processes.

  -s, --signal <name>      Signal to send first, by name or number (default: SIGTERM)
  -f, --force-after <ms>   Send SIGKILL after this time (default: 5000)
  -v, --version            Show the version
  -h, --help               Show this help

Exit codes: 0 stopped, 1 not running or not stopped, 2 wrong usage.
Windows ends processes at once, so both options have no effect there.`;

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}

function readArguments() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        signal: { type: 'string', short: 's' },
        'force-after': { type: 'string', short: 'f' },
        version: { type: 'boolean', short: 'v' },
        help: { type: 'boolean', short: 'h' },
      },
    });
  } catch (error) {
    return fail(`treestop: ${(error as Error).message}`);
  }
}

const { values, positionals } = readArguments();
if (values.help) {
  console.log(HELP);
  process.exit();
}
if (values.version) {
  const manifest = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  console.log((JSON.parse(manifest) as { version: string }).version);
  process.exit();
}
if (positionals.length === 0) fail(HELP);
// Checked before anything is stopped, so that a typing mistake does not end half of the processes.
const wrong = positionals.find((pid) => !/^\d+$/.test(pid) || !Number.isSafeInteger(Number(pid)) || Number(pid) <= 1);
if (wrong !== undefined) fail(`treestop: ${wrong} is not a process ID above 1.`);

// An unset shell variable gives an empty value, and Number(' ') is 0, which would kill at once.
for (const name of ['signal', 'force-after'] as const) {
  if (values[name]?.trim() === '') fail(`treestop: --${name} needs a value.`);
}

const options: StopOptions = {};
if (values.signal) {
  const names = Object.keys(constants.signals) as NodeJS.Signals[];
  const name = values.signal.toUpperCase().replace(/^(?!SIG)/, 'SIG');
  options.signal = names.find((key) => key === name || String(constants.signals[key]) === values.signal);
  if (!options.signal) fail(`treestop: unknown signal ${values.signal}.`);
}
if (values['force-after']) {
  options.forceAfter = Number(values['force-after']);
  if (!(options.forceAfter >= 0)) {
    fail(`treestop: --force-after must be 0 or a positive number, not "${values['force-after']}".`);
  }
}

await Promise.all(
  [...new Set(positionals.map(Number))].map(async (pid) => {
    try {
      const { found, forced } = await stopTree(pid, options);
      if (found) console.log(`${pid}: ${forced ? 'stopped by force' : 'stopped'}`);
      else {
        console.error(`${pid}: not running`);
        process.exitCode ??= 1;
      }
    } catch (error) {
      console.error(`${pid}: ${(error as Error).message.replace('treestop: ', '')}`);
      process.exitCode = error instanceof TypeError ? 2 : 1;
    }
  }),
);
