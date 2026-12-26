// One process of a test tree. It ends by itself after 60 seconds if a test fails to stop it.
import { spawn } from 'node:child_process';
import { writeSync } from 'node:fs';

const [depth, mode] = [Number(process.argv[2]), process.argv[3]];
setTimeout(() => process.exit(), 60_000);

if (mode === 'stubborn') process.on('SIGTERM', () => {});
if (mode === 'tidy') {
  process.on('SIGTERM', () => {
    setTimeout(() => {
      writeSync(1, `clean ${process.pid}\n`);
      process.exit();
    }, 100);
  });
}
if (depth > 0) {
  for (let i = 0; i < 2; i++) {
    spawn(process.execPath, [process.argv[1], String(depth - 1), mode], { stdio: ['ignore', 'inherit', 'inherit'] });
  }
}
writeSync(1, `ready ${process.pid}\n`);
