import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { DiscoveredPages } from '../scan.js';
import { readUrlsFile } from './args.js';
import { pagesJson, pagesSummary, pagesText } from './pages.js';

const found: DiscoveredPages = {
  pages: [
    { url: 'https://a.example/', reasons: ['start page', 'home page'] },
    { url: 'https://a.example/contact', reasons: ['contact page', 'linked from the footer'] },
    {
      url: 'https://a.example/blog/1',
      reasons: ['one page of the URL pattern /blog/* (4 pages found)'],
    },
  ],
  discovery: {
    mode: 'crawl',
    startUrls: ['https://a.example/'],
    maxPages: 3,
    depth: 3,
    include: [],
    exclude: ['/shop/*'],
    robots: 'respected',
    robotsFiles: [{ origin: 'https://a.example', status: 'found' }],
    sitemaps: ['https://a.example/sitemap.xml'],
    pagesFetched: 12,
    pagesFound: 140,
    seed: 42,
    templates: [{ label: 'URL pattern /blog/*', pages: 4, sampled: 'https://a.example/blog/1' }],
    skipped: [
      { url: 'https://a.example/private/', reason: 'disallowed by robots.txt' },
      { url: 'https://a.example/shop/1', reason: 'matched by --exclude' },
    ],
    skippedTotal: 2,
  },
  unreachable: [],
};

describe('the pages list', () => {
  it('writes a header, each URL after its reasons, and the pages left out as comments', () => {
    const text = pagesText(found);
    const lines = text.split('\n');
    expect(lines).toContain('# Start page: https://a.example/');
    expect(lines).toContain('# Exclude: /shop/*');
    expect(lines).toContain('# Seed: 42. Give --seed 42 to choose the same pages again.');
    expect(lines).toContain(
      '# Pages found: 140. Pages fetched: 12. Pages chosen: 3. Pages left out: 2.',
    );
    const at = lines.indexOf('https://a.example/contact');
    expect(lines.slice(at - 3, at)).toEqual(['', '# contact page', '# linked from the footer']);
    const left = lines.indexOf('# https://a.example/private/');
    expect(lines[left - 1]).toBe('# Left out: disallowed by robots.txt');
    // Removing the "# " adds a left out page back.
    expect(lines.slice(left).map((l) => l.replace(/^# /, ''))).toContain(
      'https://a.example/private/',
    );
    expect(text.endsWith('\n')).toBe(true);
    // Plain lines only, for screen readers and pipes.
    for (const line of lines) expect(line).toMatch(/^[\x20-\x7e]*$/);
  });

  it('is read back by --urls-file as exactly the pages listed, in order', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-pages-'));
    try {
      const file = join(dir, 'pages.txt');
      writeFileSync(file, pagesText(found));
      expect(await readUrlsFile(file)).toEqual(found.pages.map((p) => p.url));
      // Windows line endings, as an editor may save them.
      writeFileSync(file, pagesText(found).replace(/\n/g, '\r\n'));
      expect(await readUrlsFile(file)).toEqual(found.pages.map((p) => p.url));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('says when the list of pages left out was cut, and names unreadable start pages', () => {
    const text = pagesText({
      ...found,
      discovery: { ...found.discovery, skippedTotal: 250 },
      unreachable: [{ url: 'https://a.example/', reason: 'HTTP status 500' }],
    });
    expect(text).toContain('# Pages left out, the first 2 of 250.');
    expect(text).toContain('# Could not be read: https://a.example/ (HTTP status 500)');
  });

  it('writes JSON with the pages and the discovery object, and a summary', () => {
    const json = JSON.parse(pagesJson(found)) as Record<string, unknown>;
    expect(json.pages).toEqual(found.pages);
    expect(json.discovery).toEqual(found.discovery);
    expect(json.tool).toMatchObject({ name: '@acessivo/scanner' });
    expect(pagesSummary(found)).toBe('3 pages chosen from 140 found.');
  });
});
