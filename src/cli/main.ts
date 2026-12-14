#!/usr/bin/env node
// Entry point of the KlyzioPay CLI: `npx @klyziopay/node listen | trigger | help` (package.json "bin").
import { runCli } from './run.js';

process.once('SIGINT', () => {
  process.stdout.write('\n');
  process.exit(0);
});

runCli(process.argv.slice(2), {
  fetch: globalThis.fetch,
  forwardFetch: globalThis.fetch,
  env: process.env,
  now: () => new Date(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  out: (line) => void process.stdout.write(`${line}\n`),
  err: (line) => void process.stderr.write(`${line}\n`),
}).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`Unexpected error: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  },
);
