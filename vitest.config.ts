import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    // Integration tests start Chromium, which is slow on CI runners,
    // especially on Windows.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
