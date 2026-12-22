import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { version } from './version.js';

describe('version', () => {
  it('is the version in package.json', () => {
    const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };
    expect(version).toBe(pkg.version);
  });

  it('is a semantic version', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/);
  });
});
