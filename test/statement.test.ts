import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan, writeManual, writeReports } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Accessibility statement detection and checks (SCANNER.md section 6).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-statement-'));
  results = await scan({
    urls: [
      `${server.origin}/`,
      `${server.origin}/manual/statement.html`,
      `${server.origin}/links.html`,
    ],
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: [],
    profiles: ['uk-public-sector'],
  });
  await writeReports(results, outDir, ['json', 'md', 'html']);
  await writeManual(results, outDir);
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('accessibility statement', () => {
  it('finds the statement page and the links to statements', () => {
    const st = results.statement;
    expect(st.required).toBe(true);
    expect(st.pages).toEqual([2]);
    expect(st.page).toBe(2);
    expect(st.links.map((l) => l.href)).toEqual([`${server.origin}/accessibility.html`]);
    expect(st.linkedFromHome).toBe(true);
    expect(st.pagesWithoutLink).toEqual([3]);
  });

  it('finds the items of the statement, and says what is out of date', () => {
    const f = results.statement.facts;
    expect(f).toMatchObject({
      compliance: 'partially',
      wcagVersion: '2.1',
      prepared: '2023-03-03',
      reviewed: '2024-09-14',
    });
    expect(f?.contacts).toBeGreaterThan(0);
    expect(results.statement.ageDays).toBeGreaterThan(365);
    const notes = results.statement.notes.join('\n');
    expect(notes).toContain('last reviewed on 2024-09-14, more than a year before the scan');
    expect(notes).toContain('names WCAG 2.1; GOV.UK guidance asks');
    expect(notes).not.toContain('No assessment method was found');
    expect(notes).not.toContain('No compliance status');
  });

  it('shows the findings in the reports and the manual guidelines', () => {
    const md = readFileSync(join(outDir, 'report.md'), 'utf8');
    expect(md).toContain('### Accessibility statement');
    expect(md).toContain('- Compliance status: partially compliant');
    expect(md).toContain('Scanner: Compliance status: partially compliant');
    const html = readFileSync(join(outDir, 'report.html'), 'utf8');
    expect(html).toContain('<h3 id="statement">Accessibility statement</h3>');
    const manual = readFileSync(join(outDir, 'manual', 'standards.md'), 'utf8');
    expect(manual).toContain('- What the scanner found (check it): Prepared: 2023-03-03');
  });

  it('writes a draft statement in the GOV.UK structure', () => {
    const md = readFileSync(join(outDir, 'manual', 'statement-draft.md'), 'utf8');
    expect(md).toContain('the GOV.UK sample statement');
    expect(md).toContain('## Enforcement procedure');
    expect(md).toContain('Web Content Accessibility Guidelines version 2.2 AA standard');
    expect(md).toContain('#### Non-compliance with the accessibility regulations');
    expect(md).not.toContain('EU model statement');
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
