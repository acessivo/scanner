import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';
import { chromium } from 'playwright';
import type { Browser } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan, writeReports } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { renderHtml } from '../src/reports/html.js';
import { startFixtureServer } from './fixture-server.js';

// The HTML report must itself conform to WCAG 2.2 AA (SCANNER.md goal 6).
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

let outDir: string;
let reportUrl: string;
let browser: Browser;

beforeAll(async () => {
  const server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-html-'));
  try {
    const expected = JSON.parse(
      readFileSync(new URL('../fixtures/expected.json', import.meta.url), 'utf8'),
    ) as Record<string, string[]>;
    const results = await scan({
      urls: [
        ...Object.keys(expected).map((p) => server.origin + p),
        `${server.origin}/missing.html`,
      ],
      outDir,
      delayMs: 0,
      waitAfterLoadMs: 0,
      concurrency: 3,
      bestPractices: true,
    });
    await writeReports(results, outDir, ['html']);
  } finally {
    await server.close();
  }
  reportUrl = pathToFileURL(join(outDir, 'report.html')).href;
  browser = await chromium.launch();
}, 120_000);

afterAll(async () => {
  await browser.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('report.html', () => {
  it.each(['light', 'dark'] as const)(
    'has no axe-core violations in the %s colour scheme',
    async (colorScheme) => {
      // AxeBuilder needs a page from a context it can open pages in.
      const context = await browser.newContext({ colorScheme });
      const page = await context.newPage();
      await page.goto(reportUrl);
      const results = await new AxeBuilder({ page }).withTags(TAGS).analyze();
      await context.close();
      const summary = results.violations.map(
        (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`,
      );
      expect(summary).toEqual([]);
    },
  );

  it('reflows at 320 CSS pixels without horizontal scrolling', async () => {
    const page = await browser.newPage({ viewport: { width: 320, height: 640 } });
    await page.goto(reportUrl);
    const width = await page.evaluate('document.documentElement.scrollWidth');
    await page.close();
    expect(width).toBeLessThanOrEqual(320);
  });

  it('starts with the disclaimer and has one h1', async () => {
    const page = await browser.newPage();
    await page.goto(reportUrl);
    expect(await page.locator('h1').count()).toBe(1);
    const first = await page.locator('main > :nth-child(2)').innerText();
    expect(first).toMatch(/^Important: This is an automated accessibility scan, not an audit/);
    await page.close();
  });
});

describe('renderHtml', () => {
  it('escapes text from scanned pages', () => {
    const hostile = 'javascript:alert(1)';
    const results: ScanResults = {
      schemaVersion: '1.0.0-draft.1',
      tool: {
        name: '@acessivo/scanner',
        version: '0.0.0',
        homepage: 'https://acessivo.com',
        repository: 'https://github.com/acessivo/scanner',
      },
      engines: [],
      browser: { name: 'chromium', version: '1', userAgent: 'x' },
      settings: {
        wcagVersion: '2.2',
        level: 'AA',
        bestPractices: false,
        viewport: { width: 1, height: 1 },
        userAgent: 'x',
        timeoutMs: 1,
        waitAfterLoadMs: 0,
        delayMs: 0,
        concurrency: 1,
        maxScreenshotsPerIssue: 0,
      },
      startedAt: '2026-12-22T00:00:00.000Z',
      finishedAt: '2026-12-22T00:00:00.000Z',
      disclaimer: 'd',
      criteria: [],
      summary: {
        pagesRequested: 1,
        pagesScanned: 1,
        pagesFailed: 0,
        failures: {
          total: 1,
          elements: 1,
          critical: 1,
          serious: 0,
          moderate: 0,
          minor: 0,
          unknown: 0,
        },
        needsReview: { total: 0, elements: 0 },
        bestPractices: { total: 0, elements: 0 },
        criteria: {
          fail: 0,
          'needs-review': 0,
          'no-failures-found': 0,
          'not-tested': 0,
          'satisfied-by-errata': 0,
        },
      },
      pages: [
        {
          number: 1,
          url: hostile,
          title: '<script>alert(1)</script>',
          state: 'desktop',
          status: 'scanned',
          scannedAt: '2026-12-22T00:00:00.000Z',
          failures: 1,
          needsReview: 0,
        },
      ],
      issues: [
        {
          id: 1,
          fingerprint: '0',
          engine: 'axe-core',
          ruleId: 'x',
          outcome: 'fail',
          impact: 'critical',
          criteria: [],
          bestPractice: false,
          page: 1,
          pageUrl: hostile,
          state: 'desktop',
          description: '"><img src=x onerror=alert(1)>',
          help: '<b>h</b>',
          helpUrl: hostile,
          nodes: [
            {
              selector: '#a',
              html: '<img src=x onerror=alert(1)>',
              summary: '</pre><script>',
              fingerprint: '0',
            },
          ],
        },
      ],
    };
    const html = renderHtml(results);
    expect(html).not.toContain('<script>alert');
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('href="javascript:');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });
});
