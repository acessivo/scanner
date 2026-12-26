import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { run } from '../src/cli/run.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

let server: FixtureServer;
let base: string;

beforeAll(async () => {
  server = await startFixtureServer();
  base = mkdtempSync(join(tmpdir(), 'acessivo-cli-'));
});

afterAll(async () => {
  await server.close();
  rmSync(base, { recursive: true, force: true });
});

async function cli(argv: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    now: () => new Date('2026-12-22T12:00:00Z'),
  });
  return { code, out, err };
}

const fast = ['--delay', '0', '--wait', '0'];

describe('acessivo-scanner scan', () => {
  it('scans, writes the output folder and prints screen reader friendly lines', async () => {
    const { code, out, err } = await cli([
      'scan',
      `${server.origin}/`,
      `${server.origin}/images.html`,
      '--out-base',
      base,
      ...fast,
    ]);
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(out[0]).toBe('Scanning 2 pages against WCAG 2.2 level AA.');
    expect(out).toContain(`Page 1 of 2: scanned, 0 issues, 0 needing review. ${server.origin}/`);
    expect(out).toContain(
      `Page 2 of 2: scanned, 2 issues, 0 needing review. ${server.origin}/images.html`,
    );
    expect(out).toContain('Scan complete.');
    // Plain lines only: no box drawing, spinners or escape codes.
    for (const line of out) expect(line).toMatch(/^[\x20-\x7e]*$/);

    const folders = readdirSync(base);
    expect(folders).toEqual([`127.0.0.1-${server.origin.split(':')[2] ?? ''}-20261222T120000Z`]);
    const dir = join(base, folders[0] ?? '');
    for (const file of [
      'report.html',
      'results.json',
      'issues.csv',
      'report.md',
      'scan.log',
      'evidence',
    ]) {
      expect(existsSync(join(dir, file)), file).toBe(true);
    }
    expect(readFileSync(join(dir, 'scan.log'), 'utf8')).toContain('Requested: ');
  });

  it('exits with 1 when failures reach --fail-on, and prints JSON with --json', async () => {
    const out = join(base, 'fail-on');
    const result = await cli([
      'scan',
      `${server.origin}/images.html`,
      '--out',
      out,
      '--fail-on',
      'critical',
      '--json',
      '--formats',
      'json',
      '--no-screenshots',
      ...fast,
    ]);
    expect(result.code).toBe(1);
    const json = JSON.parse(result.out.join('\n')) as { exitCode: number; files: string[] };
    expect(json.exitCode).toBe(1);
    expect(json.files).toEqual([join(out, 'results.json')]);
    expect(result.err.some((l) => l.startsWith('Page 1 of 1: scanned'))).toBe(true);
    expect(existsSync(join(out, 'evidence'))).toBe(false);
  });

  it('exits with 3 when no page can be scanned', async () => {
    const { code, err } = await cli([
      'scan',
      `${server.origin}/missing.html`,
      '--out',
      join(base, 'missing'),
      ...fast,
    ]);
    expect(code).toBe(3);
    expect(err.join('\n')).toMatch(/no page could be scanned/);
  });

  it('exits with 2 on invalid usage, before creating any folder', async () => {
    const { code, err } = await cli(['scan', 'ftp://example.com/', '--out', join(base, 'bad')]);
    expect(code).toBe(2);
    expect(err[0]).toMatch(/^Error: Only http and https URLs/);
    expect(existsSync(join(base, 'bad'))).toBe(false);
  });

  it('prints versions', async () => {
    const { code, out } = await cli(['--version']);
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^@acessivo\/scanner: \d+\.\d+\.\d+/);
    expect(out.some((l) => l.startsWith('axe-core: '))).toBe(true);
  });
});
