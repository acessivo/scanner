import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { UsageError } from './errors.js';
import { compactTimestamp, createOutputDir, hostSlug, useOutputDir } from './output.js';

const dirs: string[] = [];
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), 'acessivo-out-'));
  dirs.push(d);
  return d;
};

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('output folders', () => {
  it('names folders by host and UTC time', () => {
    expect(compactTimestamp(new Date('2026-12-22T17:44:05.123Z'))).toBe('20261222T174405Z');
    expect(hostSlug('http://localhost:8080/a')).toBe('localhost-8080');
    expect(hostSlug('not a url')).toBe('scan');
  });

  it('never reuses an existing folder', async () => {
    const base = tmp();
    const date = new Date('2026-12-22T17:44:05Z');
    const a = await createOutputDir(base, 'https://example.com/', date);
    const b = await createOutputDir(base, 'https://example.com/', date);
    expect(basename(a)).toBe('example.com-20261222T174405Z');
    expect(basename(b)).toBe('example.com-20261222T174405Z-2');
  });

  it('refuses a chosen folder that is not empty', async () => {
    const dir = tmp();
    await expect(useOutputDir(join(dir, 'new'))).resolves.toBe(join(dir, 'new'));
    writeFileSync(join(dir, 'file.txt'), 'x');
    await expect(useOutputDir(dir)).rejects.toBeInstanceOf(UsageError);
  });
});
