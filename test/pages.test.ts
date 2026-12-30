import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { run } from '../src/cli/run.js';
import { discoverPages, scan, ScanError, UsageError } from '../src/index.js';
import type { DiscoverPagesOptions, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

let server: FixtureServer;
let base: string;

beforeAll(async () => {
  server = await startFixtureServer();
  base = mkdtempSync(join(tmpdir(), 'acessivo-pages-'));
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
    now: () => new Date('2026-12-29T12:00:00Z'),
  });
  return { code, out, err };
}

const quick: Omit<DiscoverPagesOptions, 'urls'> = { delayMs: 0, concurrency: 3 };
const fast = ['--delay', '0', '--concurrency', '3'];

/** The URL lines of a pages list. */
function urlLines(text: string): string[] {
  return text.split('\n').filter((l) => l !== '' && !l.startsWith('#'));
}

describe('discoverPages and the pages command', () => {
  it('chooses the same pages in the same order as scan, for the same options and seed', async () => {
    const options = { ...quick, urls: [`${server.origin}/`], maxPages: 6, seed: 11 };
    const found = await discoverPages(options);
    const outDir = mkdtempSync(join(base, 'scan-'));
    const scanned = await scan({
      ...options,
      outDir,
      states: [],
      screenshots: false,
      waitAfterLoadMs: 0,
    });
    expect(found.pages).toHaveLength(6);
    expect(found.pages.map((p) => p.url)).toEqual(scanned.pages.map((p) => p.url));
    expect(found.pages.map((p) => p.reasons)).toEqual(scanned.pages.map((p) => p.reasons));
    expect(found.discovery).toEqual(scanned.discovery);
  }, 120_000);

  it('lists a URL file that scan --urls-file scans exactly, in order', async () => {
    const file = join(base, 'pages.txt');
    const listed = await cli([
      'pages',
      `${server.origin}/`,
      ...fast,
      '--max-pages',
      '4',
      '--seed',
      '5',
      '--out',
      file,
    ]);
    expect(listed.code).toBe(0);
    // Standard output stays clean: the list went to the file.
    expect(listed.out).toEqual([]);
    expect(listed.err).toContain('4 pages chosen from 14 found.');
    const text = readFileSync(file, 'utf8');
    expect(text).toContain(`# Start page: ${server.origin}/`);
    expect(text).toContain('# Seed: 5. Give --seed 5 to choose the same pages again.');
    expect(text).toContain(`# start page\n# home page\n${server.origin}/\n`);
    const urls = urlLines(text);
    expect(urls).toHaveLength(4);

    const scanned = await cli([
      'scan',
      '--urls-file',
      file,
      '--out',
      join(base, 'from-list'),
      '--delay',
      '0',
      '--wait',
      '0',
      '--states',
      'none',
      '--no-screenshots',
      '--formats',
      'json',
      '--no-manual',
    ]);
    expect(scanned.code).toBe(0);
    const results = JSON.parse(
      readFileSync(join(base, 'from-list', 'results.json'), 'utf8'),
    ) as ScanResults;
    expect(results.discovery.mode).toBe('list');
    expect(results.pages.map((p) => p.url)).toEqual(urls);
  }, 120_000);

  it('writes the list to standard output, and progress to standard error only', async () => {
    const { code, out, err } = await cli([
      'pages',
      `${server.origin}/`,
      ...fast,
      '--max-pages',
      '3',
      '--seed',
      '1',
    ]);
    expect(code).toBe(0);
    expect(out).toHaveLength(1);
    expect(urlLines(out[0] ?? '')).toHaveLength(3);
    expect(err[0]).toBe('Finding pages from 1 start page.');
    expect(err.at(-1)).toBe('3 pages chosen from 14 found.');
  }, 60_000);

  it('keeps to --max-pages and its cap of 500', async () => {
    const many = await cli(['pages', `${server.origin}/`, ...fast, '--max-pages', '501']);
    expect(many.code).toBe(2);
    expect(many.err.join('\n')).toMatch(/more than 500 pages/);
    await expect(discoverPages({ urls: [`${server.origin}/`], maxPages: 501 })).rejects.toThrow(
      UsageError,
    );
    const allowed = await cli([
      'pages',
      `${server.origin}/`,
      ...fast,
      '--max-pages',
      '501',
      '--allow-many-pages',
    ]);
    expect(allowed.code).toBe(0);
    expect(urlLines(allowed.out[0] ?? '')).toHaveLength(14);
  }, 60_000);

  it('reports robots.txt and exclusions as skipped, in JSON with the discovery object', async () => {
    const { code, out } = await cli([
      'pages',
      `${server.origin}/`,
      ...fast,
      '--exclude',
      '/blog/*',
      '--json',
    ]);
    expect(code).toBe(0);
    const json = JSON.parse(out[0] ?? '') as {
      pages: { url: string; reasons: string[] }[];
      discovery: ScanResults['discovery'];
    };
    expect(json.discovery.mode).toBe('crawl');
    expect(json.discovery.skipped).toEqual(
      expect.arrayContaining([
        { url: `${server.origin}/private/secret.html`, reason: 'disallowed by robots.txt' },
        { url: `${server.origin}/blog/`, reason: 'matched by --exclude' },
      ]),
    );
    expect(json.pages.some((p) => p.url.includes('/blog/'))).toBe(false);
    expect(json.pages.every((p) => p.reasons.length > 0)).toBe(true);
    expect(json.discovery.templates.length).toBeGreaterThan(0);
  }, 60_000);

  it('exits with 3 when robots.txt disallows every page, or no start page can be read', async () => {
    const robots = await cli([
      'pages',
      `${server.origin}/private/secret.html`,
      ...fast,
      '--depth',
      '0',
    ]);
    expect(robots.code).toBe(3);
    expect(robots.out).toEqual([]);
    expect(robots.err.join('\n')).toMatch(/No page can be listed: robots.txt disallows/);
    await expect(
      discoverPages({ ...quick, urls: [`${server.origin}/private/secret.html`], depth: 0 }),
    ).rejects.toThrow(ScanError);

    const missing = await cli([
      'pages',
      `${server.origin}/missing.html`,
      ...fast,
      '--include',
      '/missing*',
    ]);
    expect(missing.code).toBe(3);
    expect(missing.err).toContain(
      `Could not be read: ${server.origin}/missing.html (HTTP status 404).`,
    );
    expect(missing.err.join('\n')).toMatch(/no start page could be read/);
  }, 60_000);

  it('lists the given URLs as they are at depth 0, without starting the browser for a given user agent', async () => {
    const found = await discoverPages({
      ...quick,
      urls: [`${server.origin}/images.html`, `${server.origin}/`],
      depth: 0,
      userAgent: 'TestAgent AcessivoScanner',
      // A browser started here would fail the test.
      launch: () => Promise.reject(new Error('the browser was started')),
    });
    expect(found.pages).toEqual([
      { url: `${server.origin}/images.html`, reasons: ['listed to scan'] },
      { url: `${server.origin}/`, reasons: ['listed to scan'] },
    ]);
    expect(found.discovery.mode).toBe('list');
  });
});
