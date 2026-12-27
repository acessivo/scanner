#!/usr/bin/env node
import { createInterface } from 'node:readline/promises';

import { run } from './run.js';

const interactive = process.stdin.isTTY && process.stderr.isTTY;

const code = await run(process.argv.slice(2), {
  stdout: (text) => {
    process.stdout.write(`${text}\n`);
  },
  stderr: (text) => {
    process.stderr.write(`${text}\n`);
  },
  ...(interactive
    ? {
        confirm: async (question: string) => {
          const rl = createInterface({ input: process.stdin, output: process.stderr });
          try {
            const answer = await rl.question(`${question} `);
            return /^y(es)?$/i.test(answer.trim());
          } finally {
            rl.close();
          }
        },
      }
    : {}),
});
process.exitCode = code;
