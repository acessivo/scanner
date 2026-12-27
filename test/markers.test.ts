import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { PageResult, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Pages covered by a pop-up and pages behind a gate (SCANNER.md section 5,
// "Other pop-ups").

let server: FixtureServer;
let outDir: string;
let results: ScanResults;
/** A scan of /markers/account alone, so the sample takes it as the sign-in page. */
let account: ScanResults;

const PAGES = [
  'plain.html',
  'newsletter.html',
  'modal.html',
  'age.html',
  'paywall.html',
  'sign-in-wall.html',
  'login.html',
  'orders',
  'members',
  'expired',
];

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-markers-'));
  const options = { depth: 0, delayMs: 0, waitAfterLoadMs: 500, concurrency: 3 };
  [results, account] = await Promise.all([
    scan({
      ...options,
      urls: PAGES.map((p) => `${server.origin}/markers/${p}`),
      outDir,
      states: ['mobile'],
    }),
    scan({
      ...options,
      urls: [`${server.origin}/markers/account`],
      outDir: join(outDir, 'account'),
      states: [],
    }),
  ]);
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

function page(name: string): PageResult {
  const p = results.pages.find((r) => r.url.endsWith(`/markers/${name}`));
  if (!p) throw new Error(`No page ${name}`);
  return p;
}

describe('pages covered by a pop-up', () => {
  it('marks a pop-up that covers most of the screen, with a screenshot, and still audits the page', () => {
    const p = page('newsletter.html');
    expect(p.status).toBe('scanned');
    for (const s of p.states) {
      expect(s.status).toBe('scanned');
      expect(s.covered?.label).toBe('Join our newsletter');
      expect(s.covered?.modal).toBe(false);
      expect(s.covered?.share).toBeGreaterThanOrEqual(50);
      expect(s.covered?.screenshot && existsSync(join(outDir, s.covered.screenshot))).toBe(true);
    }
  });

  it('marks a modal dialog that holds focus, whatever its size', () => {
    const s = page('modal.html').states[0];
    expect(s?.covered?.modal).toBe(true);
    expect(s?.covered?.label).toBe('Choose your country');
  });

  it('does not mark sticky headers, small widgets or a fixed container that holds the page', () => {
    expect(page('plain.html').states.map((s) => [s.status, s.covered])).toEqual([
      ['scanned', undefined],
      ['scanned', undefined],
    ]);
  });

  it('counts covered pages in the summary', () => {
    expect(results.summary.pagesCovered).toBe(2);
  });
});

describe('pages behind a gate', () => {
  it.each([
    ['age.html', 'age', /age gate \("are you of legal drinking age"\)/],
    ['paywall.html', 'paywall', /paywall \("subscribe to continue reading"\)/],
    ['sign-in-wall.html', 'sign-in', /sign-in wall \(a password field/],
    ['orders', 'sign-in', /sent the scanner to a sign-in page/],
    ['members', 'sign-in', /user name and password \(HTTP status 401/],
    ['expired', 'sign-in', /^the server asked for sign-in \(HTTP status 401\)$/],
  ])('marks %s as behind a gate (%s), with a screenshot, and audits nothing', (name, gate, why) => {
    const p = page(name);
    expect(p.status).toBe('gated');
    expect(p.error).toMatch(why);
    for (const s of p.states) {
      expect(s.status).toBe('gated');
      expect(s.gate).toBe(gate);
      expect(s.screenshot && existsSync(join(outDir, s.screenshot))).toBe(true);
    }
    expect(results.issues.filter((i) => i.page === p.number)).toEqual([]);
  });

  it('audits a sign-in page that was asked for', () => {
    expect(page('login.html').status).toBe('scanned');
  });

  it('audits the sign-in page that a page sampled as the sign-in page sends the scanner to', () => {
    const p = account.pages[0];
    expect(p?.reasons).toContain('sign-in page');
    expect(p?.status).toBe('scanned');
    expect(p?.finalUrl).toMatch(/\/markers\/login\.html\?next=/);
  });

  it('leaves gated pages out of the scanned pages', () => {
    expect(results.summary.pagesGated).toBe(6);
    expect(results.summary.pagesScanned).toBe(4);
    expect(results.summary.pagesFailed).toBe(0);
  });
});

describe('results file', () => {
  it('matches the results schema with covered and gated pages', () => {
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
});
