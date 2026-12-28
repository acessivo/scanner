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

async function cli(
  argv: string[],
  confirm?: (question: string) => Promise<boolean>,
): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, {
    stdout: (t) => out.push(t),
    stderr: (t) => err.push(t),
    now: () => new Date('2026-12-22T12:00:00Z'),
    ...(confirm ? { confirm } : {}),
  });
  return { code, out, err };
}

const fast = ['--delay', '0', '--wait', '0', '--states', 'none'];
const list = [...fast, '--depth', '0'];

describe('acessivo-scanner scan', () => {
  it('scans, writes the output folder and prints screen reader friendly lines', async () => {
    const { code, out, err } = await cli([
      'scan',
      `${server.origin}/`,
      `${server.origin}/images.html`,
      '--out-base',
      base,
      // The default states: desktop and mobile.
      ...list.filter((a) => a !== '--states' && a !== 'none'),
    ]);
    expect(err).toEqual([]);
    expect(code).toBe(0);
    expect(out[0]).toMatch(/^Output folder: /);
    expect(out[1]).toBe('Scanning 2 pages against WCAG 2.2 level AA, in desktop and mobile.');
    expect(out).toContain(`Page 1 of 2: scanned, 0 issues, 0 needing review. ${server.origin}/`);
    expect(out).toContain(
      `Page 2 of 2: scanned, 2 issues, 0 needing review. ${server.origin}/images.html`,
    );
    expect(out).toContain('Scan complete.');
    expect(out.some((l) => /^Manual audit guidelines: .*README\.md$/.test(l))).toBe(true);
    // Plain lines only: no box drawing, spinners or escape codes.
    for (const line of out) expect(line).toMatch(/^[\x20-\x7e]*$/);

    const folders = readdirSync(base);
    expect(folders).toEqual([`127.0.0.1-${server.origin.split(':')[2] ?? ''}-20261222T120000Z`]);
    const dir = join(base, folders[0] ?? '');
    for (const file of [
      'report.html',
      'results.json',
      'issues.csv',
      'results.sarif',
      'report.md',
      'scan.log',
      'evidence',
      'manual/README.md',
      'manual/checklist.md',
      'manual/pages/02-images.md',
    ]) {
      expect(existsSync(join(dir, file)), file).toBe(true);
    }
    const log = readFileSync(join(dir, 'scan.log'), 'utf8');
    expect(log).toContain(`Start page: ${server.origin}/`);
    expect(log).toContain(`Sample page 2: ${server.origin}/images.html (listed to scan)`);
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
      '--no-manual',
      ...list,
    ]);
    expect(result.code).toBe(1);
    const json = JSON.parse(result.out.join('\n')) as { exitCode: number; files: string[] };
    expect(json.exitCode).toBe(1);
    expect(json.files).toEqual([join(out, 'results.json')]);
    expect(result.err.some((l) => l.startsWith('Page 1 of 1: scanned'))).toBe(true);
    expect(existsSync(join(out, 'evidence'))).toBe(false);
    expect(existsSync(join(out, 'manual'))).toBe(false);
  });

  it('exits with 3 when no page can be scanned', async () => {
    const { code, err } = await cli([
      'scan',
      `${server.origin}/missing.html`,
      '--out',
      join(base, 'missing'),
      ...list,
    ]);
    expect(code).toBe(3);
    expect(err.join('\n')).toMatch(/no page could be scanned/);
  });

  it('follows links from a start page and says why each page was chosen', async () => {
    const out = join(base, 'crawl');
    const result = await cli([
      'scan',
      `${server.origin}/`,
      '--out',
      out,
      '--max-pages',
      '4',
      '--exclude',
      '/forms.html',
      '--formats',
      'md',
      '--no-screenshots',
      ...fast,
    ]);
    expect(result.err).toEqual([]);
    expect(result.out[0]).toBe('Finding pages from 1 start page.');
    expect(result.out).toContain('Scanning 4 pages against WCAG 2.2 level AA, in desktop.');
    expect(result.out.some((l) => /^Found \d+ pages; the sample has 4\.$/.test(l))).toBe(true);
    const md = readFileSync(join(out, 'report.md'), 'utf8');
    expect(md).toContain('## Pages in the sample and why');
    expect(md).toContain('Why: Start page; home page');
    expect(md).toContain('Why: Accessibility statement');
    expect(md).toContain('matched by --exclude');
    const log = readFileSync(join(out, 'scan.log'), 'utf8');
    expect(log).toMatch(/Skipped: .*\/private\/secret\.html \(disallowed by robots\.txt\)/);
    expect(log).toMatch(/Sample seed: \d+/);
  });

  it('asks before ignoring robots.txt, and needs --yes without a terminal', async () => {
    const args = ['scan', `${server.origin}/`, '--ignore-robots', ...list];
    const none = await cli([...args, '--out', join(base, 'robots-1')]);
    expect(none.code).toBe(2);
    expect(none.err[0]).toMatch(/--ignore-robots needs confirmation\. Add --yes/);
    const questions: string[] = [];
    const declined = await cli([...args, '--out', join(base, 'robots-2')], (q) => {
      questions.push(q);
      return Promise.resolve(false);
    });
    expect(declined.code).toBe(2);
    expect(questions[0]).toMatch(/only for sites you own or are allowed to test/);
    expect(existsSync(join(base, 'robots-2'))).toBe(false);
    const yes = await cli([
      ...args,
      '--yes',
      '--out',
      join(base, 'robots-3'),
      '--formats',
      'json',
      '--no-screenshots',
    ]);
    expect(yes.code).toBe(0);
  });

  it('asks before accepting cookie banners, and needs --yes without a terminal', async () => {
    const args = ['scan', `${server.origin}/consent/after.html`, '--consent', 'accept', ...list];
    const none = await cli([...args, '--out', join(base, 'accept-1')]);
    expect(none.code).toBe(2);
    expect(none.err[0]).toMatch(/--consent accept needs confirmation\. Add --yes/);
    expect(existsSync(join(base, 'accept-1'))).toBe(false);
    const questions: string[] = [];
    const declined = await cli([...args, '--out', join(base, 'accept-2')], (q) => {
      questions.push(q);
      return Promise.resolve(false);
    });
    expect(declined.code).toBe(2);
    expect(questions[0]).toMatch(/give consent on your behalf/);
  });

  it.each([
    ['--locale', 'not a tag'],
    ['--timezone', 'Mars/Olympus'],
    ['--browser-channel', 'firefox'],
  ])('rejects %s %s before creating any folder', async (option, value) => {
    const out = join(base, `bad-${option.slice(2)}`);
    const { code, err } = await cli(['scan', `${server.origin}/`, option, value, '--out', out]);
    expect(code).toBe(2);
    expect(err[0]).toMatch(/^Error: /);
    expect(existsSync(out)).toBe(false);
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
