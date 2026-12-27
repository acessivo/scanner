import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan, ScanError } from '../src/index.js';
import type { ScanOptions, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

let server: FixtureServer;
let outDir: string;
let results: ScanResults;
let requested: string[];

const quick: Omit<ScanOptions, 'urls' | 'outDir'> = {
  delayMs: 0,
  waitAfterLoadMs: 0,
  concurrency: 3,
  screenshots: false,
};

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-discover-'));
  results = await scan({ ...quick, urls: [`${server.origin}/`], outDir, seed: 7 });
  requested = [...server.requests];
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

function page(path: string): ScanResults['pages'][number] | undefined {
  return results.pages.find((p) => p.url === server.origin + path);
}

describe('finding pages on the fixture site', () => {
  it('finds pages through links, the sitemap and scripts', () => {
    const paths = results.pages.map((p) => p.url.slice(server.origin.length)).sort();
    expect(paths).toEqual(
      [
        '/',
        '/accessibility.html',
        '/blog/',
        '/blog/post-1.html',
        '/blog/post-2.html',
        '/blog/post-3.html',
        '/contrast.html',
        '/forms.html',
        '/images.html',
        '/links.html',
        '/no-title-no-lang.html',
        '/orphan.html',
        '/spa-child.html',
        '/spa.html',
      ].sort(),
    );
    expect(results.pages.every((p) => p.status === 'scanned')).toBe(true);
  });

  it('says why each page was chosen', () => {
    expect(results.pages[0]?.url).toBe(`${server.origin}/`);
    expect(page('/')?.reasons.slice(0, 2)).toEqual(['start page', 'home page']);
    expect(page('/accessibility.html')?.reasons.slice(0, 2)).toEqual([
      'accessibility statement',
      'linked from the footer',
    ]);
    expect(page('/images.html')?.reasons).toContain('linked from the navigation');
    expect(
      results.pages.some((p) => p.reasons.some((r) => r.includes('URL pattern /blog/*'))),
    ).toBe(true);
    for (const p of results.pages) expect(p.reasons.length, p.url).toBeGreaterThan(0);
  });

  it('never requests what robots.txt disallows, action links or files', () => {
    expect(requested.filter((r) => /private|logout|\.pdf/.test(r))).toEqual([]);
    expect(requested).toContain('/robots.txt');
    expect(requested).toContain('/sitemap.xml');
    expect(results.discovery.skipped).toEqual(
      expect.arrayContaining([
        { url: `${server.origin}/private/secret.html`, reason: 'disallowed by robots.txt' },
        {
          url: `${server.origin}/account/logout`,
          reason: 'looks like an action link (for example log out or delete), never followed',
        },
      ]),
    );
  });

  it('records how the pages were found', () => {
    const d = results.discovery;
    expect(d.mode).toBe('crawl');
    expect(d.robots).toBe('respected');
    expect(d.robotsFiles).toEqual([{ origin: server.origin, status: 'found' }]);
    expect(d.sitemaps).toEqual([`${server.origin}/sitemap.xml`]);
    expect(d.pagesFound).toBe(results.pages.length);
    expect(d.seed).toBe(7);
    expect(d.templates).toContainEqual(
      expect.objectContaining({ label: 'URL pattern /blog/*', pages: 3 }),
    );
  });
});

describe('scan limits and options', () => {
  it('keeps to --max-pages and repeats the sample for the same seed', async () => {
    const run = async (): Promise<string[]> => {
      const r = await scan({
        ...quick,
        urls: [`${server.origin}/`],
        outDir,
        maxPages: 5,
        seed: 3,
      });
      return r.pages.map((p) => p.url);
    };
    const first = await run();
    expect(first).toHaveLength(5);
    expect(await run()).toEqual(first);
  }, 60_000);

  it('scans only the given pages at depth 0, and keeps to --include', async () => {
    const list = await scan({
      ...quick,
      urls: [`${server.origin}/`, `${server.origin}/images.html`],
      outDir,
      depth: 0,
    });
    expect(list.pages.map((p) => p.reasons)).toEqual([['listed to scan'], ['listed to scan']]);
    expect(list.discovery.mode).toBe('list');

    const blog = await scan({
      ...quick,
      urls: [`${server.origin}/blog/`],
      outDir,
      include: ['/blog/*'],
    });
    expect(blog.pages.map((p) => new URL(p.url).pathname).sort()).toEqual([
      '/blog/',
      '/blog/post-1.html',
      '/blog/post-2.html',
      '/blog/post-3.html',
    ]);
  }, 60_000);

  it('visits pages robots.txt disallows only when told to ignore it', async () => {
    const r = await scan({
      ...quick,
      urls: [`${server.origin}/`],
      outDir,
      respectRobots: false,
      maxPages: 50,
    });
    expect(r.discovery.robots).toBe('ignored');
    expect(r.pages.map((p) => p.url)).toContain(`${server.origin}/private/secret.html`);
  }, 60_000);

  it('stops when robots.txt disallows every page given', async () => {
    await expect(
      scan({ ...quick, urls: [`${server.origin}/private/secret.html`], outDir, depth: 0 }),
    ).rejects.toThrow(ScanError);
  });

  it('needs an explicit option above 500 pages', async () => {
    await expect(
      scan({ ...quick, urls: [`${server.origin}/`], outDir, maxPages: 501 }),
    ).rejects.toThrow(/more than 500 pages/);
  });
});
