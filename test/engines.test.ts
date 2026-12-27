import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// The IBM Equal Access engine next to axe-core (SCANNER.md section 6).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;
const logs: string[] = [];

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-engines-'));
  results = await scan({
    urls: ['/images.html', '/forms.html', '/no-title-no-lang.html'].map((p) => server.origin + p),
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: [],
    engines: ['axe', 'ibm'],
    log: (line) => logs.push(line),
  });
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('IBM Equal Access engine', () => {
  it('is recorded with its version, next to axe-core', () => {
    expect(results.settings.engines).toEqual(['axe', 'ibm']);
    expect(results.engines.map((e) => e.name).slice(0, 2)).toEqual([
      'axe-core',
      'ibm-equal-access',
    ]);
    expect(results.engines[1]?.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(results.engines[1]?.rulesRun).toBeGreaterThan(0);
  });

  it('merges an element both engines fail for the same criterion into one issue', () => {
    const issue = results.issues.find(
      (i) => i.ruleId === 'image-alt' && i.pageUrl.endsWith('/images.html'),
    );
    expect(issue?.alsoFoundBy?.map((a) => a.ruleId)).toContain('img_alt_valid');
    expect(issue?.alsoFoundBy?.[0]?.helpUrl).toMatch(
      /^https:\/\/able\.ibm\.com\/rules\/archives\/[\d.]+\/doc\/en-US\/img_alt_valid\.html$/,
    );
    expect(issue?.nodes.some((n) => n.summary.includes('IBM Equal Access (img_alt_valid):'))).toBe(
      true,
    );
    // No separate IBM issue for the same image.
    const ibmImage = results.issues.filter(
      (i) => i.ruleId === 'img_alt_valid' && i.pageUrl.endsWith('/images.html'),
    );
    expect(ibmImage).toEqual([]);
  });

  it('reports what only the IBM engine finds as its own issues, mapped to criteria', () => {
    const own = results.issues.filter((i) => i.engine === 'ibm-equal-access');
    expect(own.length).toBeGreaterThan(0);
    for (const i of own) {
      expect(i.bestPractice).toBe(false);
      expect(i.criteria.length).toBeGreaterThan(0);
      expect(i.helpUrl).toMatch(/^https:\/\/able\.ibm\.com\//);
    }
  });

  it('counts criteria its rules test as tested', () => {
    const tested = results.criteria.filter((c) => c.rules.some((r) => r.includes('_')));
    expect(tested.length).toBeGreaterThan(0);
  });

  it('logs how many elements were merged and the time spent', () => {
    expect(
      logs.some((l) => /^IBM Equal Access: \d+ elements also reported by axe-core/.test(l)),
    ).toBe(true);
  });

  it('writes results that match the schema', () => {
    const schema = JSON.parse(
      readFileSync(new URL('../schema/results.v1.json', import.meta.url), 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    addFormats.default(ajv);
    const validate = ajv.compile(schema);
    expect(validate(JSON.parse(JSON.stringify(results))), ajv.errorsText(validate.errors)).toBe(
      true,
    );
  });

  it('refuses unknown engines and turning axe-core off', async () => {
    await expect(scan({ urls: [server.origin], outDir, engines: ['wave'] })).rejects.toThrow(
      /Unknown engine: wave/,
    );
    await expect(scan({ urls: [server.origin], outDir, engines: ['ibm'] })).rejects.toThrow(
      /cannot be turned off/,
    );
  });
});
