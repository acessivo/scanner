import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { exitCodeFor, scan, writeReports } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

const expected = JSON.parse(
  readFileSync(new URL('../fixtures/expected.json', import.meta.url), 'utf8'),
) as Record<string, string[]>;

let server: FixtureServer;
let outDir: string;
let results: ScanResults;
const progress: number[] = [];

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-scan-'));
  results = await scan({
    urls: [...Object.keys(expected).map((p) => server.origin + p), `${server.origin}/missing.html`],
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    concurrency: 3,
    onPage: (page) => progress.push(page.number),
  });
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('scanning the fixture site', () => {
  it('finds exactly the expected failures on each page', () => {
    for (const [path, rules] of Object.entries(expected)) {
      const page = results.pages.find((p) => p.url === server.origin + path);
      expect(page?.status, path).toBe('scanned');
      const found = results.issues
        .filter((i) => i.page === page?.number && i.outcome === 'fail')
        .map((i) => i.ruleId)
        .sort();
      expect(found, path).toEqual(rules);
    }
  });

  it('reports a page that does not load as failed, and goes on', () => {
    const missing = results.pages.find((p) => p.url.endsWith('/missing.html'));
    expect(missing?.status).toBe('failed');
    expect(missing?.error).toContain('404');
    expect(results.summary.pagesFailed).toBe(1);
    expect(results.summary.pagesScanned).toBe(Object.keys(expected).length);
  });

  it('calls onPage once per page', () => {
    expect([...progress].sort((a, b) => a - b)).toEqual(results.pages.map((p) => p.number));
  });

  it('records evidence for each failing element', () => {
    const image = results.issues.find((i) => i.ruleId === 'image-alt');
    const node = image?.nodes[0];
    expect(node?.selector).toBe('#no-alt');
    expect(node?.xpath).toBe("//img[@id='no-alt']");
    expect(node?.html).toContain('<img id="no-alt"');
    expect(node?.screenshot).toMatch(/^evidence\/page-\d+-image-alt-1\.png$/);
    expect(existsSync(join(outDir, node?.screenshot ?? 'missing'))).toBe(true);
    for (const page of results.pages.filter((p) => p.status === 'scanned')) {
      expect(page.screenshot && existsSync(join(outDir, page.screenshot)), page.url).toBe(true);
    }
  });

  it('maps issues to success criteria and summarizes them', () => {
    const contrast = results.criteria.find((c) => c.id === '1.4.3');
    expect(contrast?.status).toBe('fail');
    const captions = results.criteria.find((c) => c.id === '1.2.2');
    expect(captions?.status).toBe('not-tested');
    const bypass = results.criteria.find((c) => c.id === '2.4.1');
    expect(bypass?.status).toBe('no-failures-found');
    expect(results.criteria).toHaveLength(55);
    expect(results.summary.failures.total).toBe(Object.values(expected).flat().length);
  });

  it('records the environment', () => {
    expect(results.engines[0]?.name).toBe('axe-core');
    expect(results.browser.userAgent).toMatch(
      /AcessivoScanner\/\d+\.\d+\.\d+ \(\+https:\/\/github\.com\/acessivo\/scanner\)$/,
    );
    expect(results.disclaimer).toMatch(/not an audit/);
  });

  it('sets exit codes from --fail-on', () => {
    expect(exitCodeFor(results)).toBe(0);
    expect(exitCodeFor(results, 'critical')).toBe(1);
  });

  it('writes the reports', async () => {
    const written = await writeReports(results, outDir);
    expect(written.map((p) => p.slice(outDir.length + 1)).sort()).toEqual([
      'issues.csv',
      'report.html',
      'report.md',
      'results.json',
    ]);
    const md = readFileSync(join(outDir, 'report.md'), 'utf8');
    expect(md.split('\n')[2]).toMatch(/^Important: This is an automated accessibility scan/);
    const json = JSON.parse(readFileSync(join(outDir, 'results.json'), 'utf8')) as ScanResults;
    expect(json.issues).toHaveLength(results.issues.length);
  });

  it('writes results that match the published JSON Schema', () => {
    const schema = JSON.parse(
      readFileSync(new URL('../schema/results.v1.json', import.meta.url), 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    addFormats.default(ajv);
    const validate = ajv.compile(schema);
    const json = JSON.parse(readFileSync(join(outDir, 'results.json'), 'utf8')) as unknown;
    expect(validate(json), JSON.stringify(validate.errors, null, 2)).toBe(true);
  });
});
