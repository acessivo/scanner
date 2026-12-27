import { availableParallelism } from 'node:os';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Integration tests start Chromium, which is slow on CI runners,
    // especially on Windows.
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // Most test files start their own Chromium and scan several pages; more
    // than a few at once starve each other of CPU and time out.
    maxWorkers: Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2))),
  },
});
