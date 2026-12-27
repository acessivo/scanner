import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { AxeBuilder } from '@axe-core/playwright';
import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { run } from '../src/cli/run.js';
import { scan, writeReports } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Site-wide grouping, --baseline and compare (SCANNER.md section 5, "Results model").

let server: FixtureServer;
let base: string;
let before: ScanResults;
let after: ScanResults;

const page = (name: string): string => `${server.origin}/sitewide/${name}.html`;
const fast = { depth: 0, delayMs: 0, waitAfterLoadMs: 0, states: [] };

beforeAll(async () => {
  server = await startFixtureServer();
  base = mkdtempSync(join(tmpdir(), 'acessivo-sitewide-'));
  before = await scan({ ...fast, urls: [page('one'), page('two')], outDir: join(base, 'a') });
  after = await scan({
    ...fast,
    urls: [page('one'), page('two'), page('three')],
    outDir: join(base, 'b'),
    baseline: before,
  });
  await writeReports(after, join(base, 'b'), ['html', 'md', 'json', 'csv', 'sarif']);
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(base, { recursive: true, force: true });
});

describe('site-wide issues', () => {
  it('groups the logo every page fails into one issue with the pages', () => {
    const logo = after.issues.filter((i) => i.ruleId === 'image-alt');
    expect(logo).toHaveLength(1);
    expect(logo[0]?.id).toBe(1);
    expect(logo[0]?.pages).toEqual([1, 2, 3]);
    expect(logo[0]?.nodes).toHaveLength(1);
    expect(logo[0]?.nodes[0]?.selector).toBe('img');
    expect(logo[0]?.nodes[0]?.pages).toEqual([1, 2, 3]);
    expect(after.summary.failures.total).toBe(3);
    // The empty link is also reported by the keyboard walk, as needing review.
    expect(after.issues.filter((i) => i.ruleId === 'focus-hidden-element')).toHaveLength(1);
  });

  it('keeps issues of one page on that page', () => {
    const own = after.issues.filter((i) => !i.pages).map((i) => [i.ruleId, i.page]);
    expect(own).toEqual(
      expect.arrayContaining([
        ['link-name', 1],
        ['button-name', 2],
      ]),
    );
    // Page counts still include the shared logo.
    expect(after.pages.map((p) => p.failures)).toEqual([2, 2, 1]);
  });

  it('writes reports with a site-wide section', () => {
    const md = readFileSync(join(base, 'b', 'report.md'), 'utf8');
    expect(md).toContain('## Site-wide issues');
    expect(md).toContain('- Pages: 3 (pages 1, 2 and 3)');
    expect(md).toContain('Site-wide issues also on this page: issue 1.');
    const csv = readFileSync(join(base, 'b', 'issues.csv'), 'utf8');
    expect(csv.split('\r\n')[0]).toContain(',pages,');
    expect(csv).toContain(',1; 2; 3,');
    const sarif = JSON.parse(readFileSync(join(base, 'b', 'results.sarif'), 'utf8')) as {
      runs: { results: { ruleId: string; relatedLocations?: unknown[] }[] }[];
    };
    const logo = sarif.runs[0]?.results.find((r) => r.ruleId === 'image-alt');
    expect(logo?.relatedLocations).toHaveLength(2);
  });
});

describe('--baseline', () => {
  it('compares only the pages both scans covered', () => {
    const c = after.comparison;
    expect(c?.pages).toEqual({ compared: 2, onlyInBaseline: [], onlyInCurrent: [page('three')] });
    expect(c?.counts).toEqual({
      new: 0,
      existing: 4,
      notCompared: 0,
      fixed: 0,
      newFailureElements: 0,
    });
    expect(after.issues.every((i) => i.baseline?.status === 'existing')).toBe(true);
  });

  it('writes results that match the schema', () => {
    const schema = JSON.parse(
      readFileSync(new URL('../schema/results.v1.json', import.meta.url), 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    addFormats.default(ajv);
    const validate = ajv.compile(schema);
    const written = JSON.parse(readFileSync(join(base, 'b', 'results.json'), 'utf8')) as unknown;
    expect(validate(written), ajv.errorsText(validate.errors)).toBe(true);
  });

  it('shows the comparison in an HTML report with no axe-core violations', async () => {
    const html = readFileSync(join(base, 'b', 'report.html'), 'utf8');
    expect(html).toContain('<h2 id="comparison">Compared with the baseline scan</h2>');
    expect(html).toContain('<h2 id="site-wide">Site-wide issues</h2>');
    const browser = await chromium.launch();
    try {
      const context = await browser.newContext();
      const tab = await context.newPage();
      await tab.goto(pathToFileURL(join(base, 'b', 'report.html')).href);
      const axe = await new AxeBuilder({ page: tab })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze();
      expect(axe.violations.map((v) => v.id)).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});

async function cli(argv: string[]): Promise<{ code: number; out: string[]; err: string[] }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await run(argv, { stdout: (t) => out.push(t), stderr: (t) => err.push(t) });
  return { code, out, err };
}

const flags = ['--delay', '0', '--wait', '0', '--states', 'none', '--depth', '0'];

describe('acessivo-scanner --baseline and compare', () => {
  it('fails on failures only on pages the baseline did not cover', async () => {
    const first = await cli(['scan', page('three'), '--out', join(base, 'c'), ...flags]);
    expect(first.code).toBe(0);
    const second = await cli([
      'scan',
      page('one'),
      page('two'),
      page('three'),
      '--out',
      join(base, 'd'),
      '--baseline',
      join(base, 'c', 'results.json'),
      '--fail-on',
      'serious',
      ...flags,
    ]);
    expect(second.err).toEqual([]);
    expect(second.out).toContain('Compared with the baseline scan:');
    expect(second.out).toContain('Pages compared: 1 scanned in both');
    expect(second.out).toContain('Issues not compared: 3, on pages only in this scan');
    expect(second.out).toContain(
      'Result: new failures at or above the "serious" impact were found.',
    );
    expect(second.code).toBe(1);
  }, 60_000);

  it('compares two results files', async () => {
    const { code, out } = await cli([
      'compare',
      join(base, 'd', 'results.json'),
      join(base, 'c', 'results.json'),
      '--fail-on',
      'serious',
    ]);
    expect(code).toBe(0);
    expect(out).toContain('Pages compared: 1 scanned in both');
    expect(out).toContain('Fixed issues: 0');
    expect(out).toContain('Pages only in the baseline scan: 2');
  });

  it('prints the comparison as JSON', async () => {
    const { code, out } = await cli([
      'compare',
      join(base, 'c', 'results.json'),
      join(base, 'd', 'results.json'),
      '--json',
    ]);
    expect(code).toBe(0);
    const json = JSON.parse(out.join('\n')) as {
      exitCode: number;
      counts: { notCompared: number };
    };
    expect(json.exitCode).toBe(0);
    expect(json.counts.notCompared).toBe(3);
  });

  it('refuses a file that is not scanner results', async () => {
    const { code, err } = await cli([
      'compare',
      fileURLToPath(new URL('../package.json', import.meta.url)),
      join(base, 'c', 'results.json'),
    ]);
    expect(code).toBe(2);
    expect(err[0]).toMatch(/is not a results\.json file written by the scanner\.$/);
  });
});
