import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { renderManual, scan, writeManual, writeReports } from '../src/index.js';
import type { PageInventory, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// The page inventory and the manual audit guidelines (SCANNER.md section 8).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;
let inventory: PageInventory | undefined;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-manual-'));
  results = await scan({
    urls: [`${server.origin}/manual/inventory.html`, `${server.origin}/images.html`],
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: ['mobile'],
    profiles: ['eu-public-sector'],
  });
  inventory = results.pages[0]?.states.find((s) => s.state === 'desktop')?.inventory;
  await writeReports(results, outDir, ['json']);
  await writeManual(results, outDir);
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

describe('page inventory', () => {
  it('is taken on desktop only', () => {
    expect(inventory).toBeDefined();
    expect(results.pages[0]?.states.find((s) => s.state === 'mobile')?.inventory).toBeUndefined();
    expect(inventory?.pageLang).toBe('en');
  });

  it('lists images with their text alternatives', () => {
    const logo = inventory?.images.find((i) => i.selector === '#logo');
    expect(logo).toMatchObject({ alt: 'Acme logo', decorative: false, inLink: false, width: 40 });
    expect(inventory?.images.find((i) => i.selector === '#spacer')?.decorative).toBe(true);
    expect(inventory?.images.find((i) => i.selector === '#home-icon')?.inLink).toBe(true);
  });

  it('lists media with their tracks, headings, landmarks and tables', () => {
    expect(inventory?.media[0]).toMatchObject({ kind: 'video', controls: true, autoplay: false });
    expect(inventory?.media[0]?.tracks).toEqual([
      { kind: 'captions', lang: 'en', label: 'English' },
    ]);
    expect(inventory?.headings.map((h) => [h.level, h.text])).toContainEqual([3, 'Report']);
    expect(inventory?.headings[0]).toMatchObject({ level: 1, text: 'Inventory fixture' });
    const roles = inventory?.landmarks.map((l) => l.role);
    expect(roles).toEqual(['banner', 'navigation', 'main', 'form', 'contentinfo']);
    expect(inventory?.landmarks.find((l) => l.role === 'navigation')?.name).toBe('Main');
    expect(inventory?.tables[0]).toMatchObject({ caption: 'Prices', rows: 2, headers: 2 });
  });

  it('lists links, documents, controls and form fields', () => {
    expect(inventory?.links.filter((l) => l.name === 'Read more')).toHaveLength(2);
    expect(inventory?.documents.map((d) => d.type)).toEqual(['pdf', 'xlsx']);
    expect(inventory?.links.find((l) => l.selector === '#sheet')?.newWindow).toBe(true);
    expect(inventory?.controls.find((c) => c.selector === '#send')).toMatchObject({
      name: 'Submit form',
      visibleText: 'Send',
    });
    expect(inventory?.forms.find((f) => f.selector === '#email')).toMatchObject({
      type: 'email',
      label: 'Email',
      required: true,
      autocomplete: 'email',
      instructions: 'We reply within two days.',
    });
    expect(inventory?.forms.find((f) => f.selector === '#phone')).toMatchObject({
      label: 'Phone',
      hasLabelElement: false,
      placeholder: 'Phone',
    });
  });

  it('lists widgets, pointer interactions, time limits, tooltips and languages', () => {
    const kinds = inventory?.dynamic.map((d) => d.kind);
    expect(kinds).toContain('disclosure');
    expect(kinds).toContain('live region');
    expect(inventory?.pointer.find((p) => p.selector === '#drag')?.kind).toBe('draggable');
    expect(inventory?.timing.some((t) => t.text.includes('session will expire'))).toBe(true);
    expect(inventory?.hover.find((h) => h.selector === '#tip')?.text).toBe('More about this');
    expect(inventory?.language).toEqual([
      { selector: '#pt', lang: 'pt', text: 'Olá, bem-vindo ao nosso site.' },
    ]);
    expect(inventory?.counts.images).toBe(inventory?.images.length);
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

describe('manual audit guidelines', () => {
  it('writes the files of SCANNER.md section 8', () => {
    const paths = renderManual(results).map((f) => f.path);
    expect(paths).toEqual([
      'manual/README.md',
      'manual/checklist.md',
      'manual/checklist.csv',
      'manual/report-template.md',
      'manual/statement-draft.md',
      'manual/standards.md',
      'manual/pages/01-manual-inventory.md',
      'manual/pages/02-images.md',
    ]);
    for (const p of paths) expect(existsSync(join(outDir, ...p.split('/'))), p).toBe(true);
  });

  it('lists every criterion in scope with what to check, the result line and where to look', () => {
    const md = readFileSync(join(outDir, 'manual', 'checklist.md'), 'utf8');
    // eu-public-sector scans at WCAG 2.1 AA: 50 criteria.
    expect(md.match(/^#### /gm)).toHaveLength(50);
    expect(md).toMatch(/^#### 1\.1\.1 Non-text Content \(level A\)$/m);
    expect(md).toContain('- Automated: Failures found (issue');
    expect(md).toContain('- What to check: ');
    expect(md).toContain('Result (pass, fail or not applicable):');
    expect(md).toContain('[page 1](<pages/01-manual-inventory.md>)');
    expect(md).not.toMatch(/^#### 2\.4\.11 /m);
  });

  it('writes one checklist row per criterion and page', () => {
    const csv = readFileSync(join(outDir, 'manual', 'checklist.csv'), 'utf8').trimEnd();
    const rows = csv.split('\r\n');
    expect(rows[0]).toBe('criterion,name,level,page,url,check,automated,issues,result,notes');
    expect(rows).toHaveLength(1 + 50 * 2);
  });

  it('points at the elements of each page', () => {
    const md = readFileSync(join(outDir, 'manual', 'pages', '01-manual-inventory.md'), 'utf8');
    expect(md).toMatch(/^# Page 1: Inventory fixture$/m);
    expect(md).toMatch(/^## Images \(1\.1\.1, 1\.4\.5\)$/m);
    expect(md).toContain('` #logo `: alt ` Acme logo `');
    expect(md).toContain('same name, different places');
    expect(md).toContain('name does not include the visible text ` Send `');
    expect(md).toContain('PDF ` Annual report `');
    expect(md).toContain('EN 301 549 clause 10');
    expect(md).toMatch(/^## Focus order/m);
  });

  it('writes a draft report with the automated findings and every criterion to be tested', () => {
    const md = readFileSync(join(outDir, 'manual', 'report-template.md'), 'utf8');
    expect(md).toMatch(/^# Draft accessibility audit report: /);
    expect(md).toContain('Draft: this report is a skeleton');
    expect(md.match(/^- Result: To be tested$/gm)?.length).toBe(49);
    expect(md).toContain('- Result: Satisfied: always satisfied for HTML under the W3C errata');
    expect(md).toMatch(/^ {2}- Issue \d+: .*\(fail, impact critical/m);
    expect(md).toContain('## 4. Requirements outside WCAG');
  });

  it('writes a draft statement in the EU model structure for the EU public sector', () => {
    const md = readFileSync(join(outDir, 'manual', 'statement-draft.md'), 'utf8');
    expect(md).toMatch(/^Draft: an accessibility statement/);
    expect(md).toContain('the EU model statement (Implementing Decision (EU) 2018/1523)');
    expect(md).toContain('### (a) Non-compliance with [the national legislation]');
    expect(md).toMatch(/This fails WCAG 2\.1 success criteri(on|a) /);
    expect(md).not.toContain('Equality and Human Rights Commission');
  });

  it('lists the requirements outside WCAG of the chosen standards', () => {
    const md = readFileSync(join(outDir, 'manual', 'standards.md'), 'utf8');
    expect(md).toContain('## Web Accessibility Directive');
    expect(md).toContain('### 12.1.1 Accessibility and compatibility features');
    expect(md).toContain('- Applies: always');
  });
});
