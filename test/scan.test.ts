import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv } from 'ajv';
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
    states: ['mobile', 'dark'],
    profiles: ['uk-public-sector', 'us-508'],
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
    expect(node?.screenshot).toMatch(/^evidence\/page-\d+-desktop-image-alt-1\.png$/);
    expect(existsSync(join(outDir, node?.screenshot ?? 'missing'))).toBe(true);
    for (const page of results.pages.filter((p) => p.status === 'scanned')) {
      for (const state of page.states) {
        expect(state.screenshot && existsSync(join(outDir, state.screenshot)), page.url).toBe(true);
      }
    }
  });

  it('scans each page in every state and reports each issue once, with its states', () => {
    expect(results.settings.states.map((s) => s.name)).toEqual(['desktop', 'mobile', 'dark']);
    const mobile = results.settings.states[1];
    expect(mobile?.isMobile).toBe(true);
    expect(mobile?.viewport.width).toBeLessThan(500);
    expect(mobile?.userAgent).toMatch(/Android.*Mobile.*AcessivoScanner\//);
    const page = results.pages.find((p) => p.url.endsWith('/states.html'));
    expect(page?.states.map((s) => [s.state, s.status])).toEqual([
      ['desktop', 'scanned'],
      ['mobile', 'scanned'],
      ['dark', 'scanned'],
    ]);
    const on = (rule: string) =>
      results.issues.find((i) => i.page === page?.number && i.ruleId === rule);
    expect(on('image-alt')?.states).toEqual(['desktop', 'mobile', 'dark']);
    expect(on('image-alt')?.nodes).toHaveLength(1);
    expect(on('button-name')?.states).toEqual(['mobile']);
    expect(on('button-name')?.nodes[0]?.screenshot).toMatch(/-mobile-button-name-1\.png$/);
    expect(on('color-contrast')?.states).toEqual(['dark']);
    expect(page?.states.map((s) => s.failures)).toEqual([1, 2, 2]);
    expect(page?.failures).toBe(3);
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

  it('reports on the standards of the profiles, at the highest WCAG version they need', () => {
    expect(results.settings.profiles).toEqual(['uk-public-sector', 'us-508']);
    expect(results.settings.wcagVersion).toBe('2.2');
    expect(results.standards.map((s) => s.id)).toEqual(['uk-psbar', 'us-508']);
    const s508 = results.standards.find((s) => s.id === 'us-508');
    // WCAG 2.0 A and AA: 38 criteria, 4.1.1 included although a 2.2 scan has no result for it.
    expect(s508?.criteria).toHaveLength(38);
    expect(s508?.criteria.find((c) => c.id === '4.1.1')?.status).toBe('satisfied-by-errata');
    expect(s508?.criteria.find((c) => c.id === '1.4.3')?.status).toBe('fail');
    expect(s508?.requirements.length).toBeGreaterThan(0);
    const uk = results.standards.find((s) => s.id === 'uk-psbar');
    expect(uk?.criteria).toHaveLength(55);
    expect(uk?.counts.fail).toBe(results.summary.criteria.fail);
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
      'results.sarif',
    ]);
    const md = readFileSync(join(outDir, 'report.md'), 'utf8');
    expect(md.split('\n')[2]).toMatch(/^Important: This is an automated accessibility scan/);
    expect(md).toContain('## Standards and laws');
    expect(md).toContain('### Section 508 of the Rehabilitation Act');
    expect(md).toMatch(/Scanned against WCAG 2\.2 level AA, with UK Public Sector Bodies/);
    const html = readFileSync(join(outDir, 'report.html'), 'utf8');
    expect(html).toContain('<h2 id="standards">Standards and laws</h2>');
    expect(html).toContain('<a href="#standards">Standards and laws</a>');
    const json = JSON.parse(readFileSync(join(outDir, 'results.json'), 'utf8')) as ScanResults;
    expect(json.issues).toHaveLength(results.issues.length);
  });

  it('writes SARIF 2.1.0: one run per engine and one result per element, with stable fingerprints', () => {
    const schema = JSON.parse(
      readFileSync(new URL('./schemas/sarif-2.1.0.json', import.meta.url), 'utf8'),
    ) as object;
    const ajv = new Ajv({ allErrors: true, strict: false });
    addFormats.default(ajv);
    const validate = ajv.compile(schema);
    const sarif = JSON.parse(readFileSync(join(outDir, 'results.sarif'), 'utf8')) as {
      version: string;
      runs: {
        tool: { driver: { name: string; version?: string; rules: { id: string }[] } };
        results: {
          ruleId: string;
          level: string;
          locations: {
            physicalLocation: { artifactLocation: { uri: string } };
            logicalLocations: { fullyQualifiedName: string }[];
          }[];
          partialFingerprints: Record<string, string>;
        }[];
      }[];
    };
    expect(validate(sarif), ajv.errorsText(validate.errors)).toBe(true);
    expect(sarif.version).toBe('2.1.0');
    const run = sarif.runs[0];
    expect(run?.tool.driver.name).toBe('axe-core');
    expect(run?.tool.driver.version).toBe(results.engines[0]?.version);
    const elements = results.issues
      .filter((i) => i.engine === 'axe-core')
      .reduce((n, i) => n + i.nodes.length, 0);
    expect(run?.results).toHaveLength(elements);
    const alt = results.issues.find((i) => i.ruleId === 'image-alt');
    const result = run?.results.find((r) => r.ruleId === 'image-alt');
    expect(result?.level).toBe('error');
    expect(result?.locations[0]?.physicalLocation.artifactLocation.uri).toBe(alt?.pageUrl);
    expect(result?.locations[0]?.logicalLocations[0]?.fullyQualifiedName).toBe(
      alt?.nodes[0]?.selector,
    );
    expect(result?.partialFingerprints.primaryLocationLineHash).toBe(
      `${alt?.nodes[0]?.fingerprint ?? ''}:1`,
    );
    expect(run?.tool.driver.rules.map((r) => r.id)).toContain('image-alt');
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
