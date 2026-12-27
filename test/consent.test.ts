import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { ScanOptions, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Cookie banners, consent dialogs and pop-ups (SCANNER.md section 5). Each
// scan is one banner page then a later page that shows the stored choice.

let server: FixtureServer;
const dirs: string[] = [];
const runs: Record<string, ScanResults> = {};

async function run(name: string, page: string, options: Partial<ScanOptions> = {}): Promise<void> {
  const outDir = mkdtempSync(join(tmpdir(), `acessivo-consent-${name}-`));
  dirs.push(outDir);
  runs[name] = await scan({
    urls: [`${server.origin}/consent/${page}`, `${server.origin}/consent/after.html`],
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    concurrency: 2,
    states: [],
    ...options,
  });
}

beforeAll(async () => {
  server = await startFixtureServer();
  await Promise.all([
    run('onetrust', 'onetrust.html', { states: ['mobile'] }),
    run('cookiebot', 'cookiebot.html'),
    run('custom', 'custom-modal.html'),
    run('keyboard', 'no-keyboard.html'),
    run('iframe', 'iframe.html'),
    run('pay', 'pay.html'),
    run('accept', 'onetrust.html', { consent: 'accept' }),
    run('hide', 'onetrust.html', { consent: 'hide' }),
    run('leave', 'onetrust.html', { consent: 'leave' }),
    run('popup', 'popup.html', { dismiss: ['#close-newsletter'] }),
  ]);
}, 180_000);

afterAll(async () => {
  await server.close();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function get(name: string): ScanResults {
  const r = runs[name];
  if (!r) throw new Error(`No scan named ${name}`);
  return r;
}
const later = (r: ScanResults) => r.pages[1]?.states.map((s) => s.title);
const issuesOf = (r: ScanResults, rule: string) => r.issues.filter((i) => i.ruleId === rule);

describe('cookie banners', () => {
  it('finds a known platform, audits the banner once per state, and rejects it with the keyboard', () => {
    const r = get('onetrust');
    expect(
      r.consent.map((c) => [c.state, c.page, c.platform, c.how, c.dismissedBy, c.control]),
    ).toEqual([
      ['desktop', 1, 'OneTrust', 'platform', 'keyboard', 'Reject all'],
      ['mobile', 1, 'OneTrust', 'platform', 'keyboard', 'Reject all'],
    ]);
    expect(r.consent[0]?.selector).toBe('#onetrust-banner-sdk');
    expect(
      r.consent[0]?.screenshot && existsSync(join(dirs[0] ?? '', r.consent[0].screenshot)),
    ).toBe(true);
    // The choice is stored, so the later page shows no banner, in every state.
    expect(later(r)).toEqual(['fixture_consent=reject', 'fixture_consent=reject']);
    const logo = issuesOf(r, 'image-alt');
    expect(logo).toHaveLength(1);
    expect(logo[0]).toMatchObject({
      component: 'consent banner',
      page: 1,
      states: ['desktop', 'mobile'],
    });
    expect(logo[0]?.nodes[0]?.selector).toBe('#banner-logo');
  });

  it('reports nothing about an accessible modal dialog, and answers it', () => {
    const r = get('cookiebot');
    expect(r.consent[0]).toMatchObject({
      platform: 'Cookiebot',
      modal: true,
      dismissedBy: 'keyboard',
      control: 'Deny',
    });
    expect(r.issues.filter((i) => i.component === 'consent banner')).toEqual([]);
    expect(later(r)).toEqual(['fixture_consent=reject']);
  });

  it('finds an unknown banner by its look, and flags a modal banner that is not a dialog', () => {
    const r = get('custom');
    expect(r.consent[0]).toMatchObject({
      how: 'heuristic',
      modal: true,
      dismissedBy: 'keyboard',
      control: 'Reject all',
    });
    expect(r.consent[0]?.platform).toBeUndefined();
    expect(issuesOf(r, 'consent-dialog-role')[0]).toMatchObject({
      outcome: 'needs-review',
      component: 'consent banner',
      criteria: ['4.1.2'],
    });
    expect(issuesOf(r, 'consent-background-hidden')).toHaveLength(1);
    expect(r.engines.map((e) => e.name)).toContain('acessivo-scanner');
    expect(later(r)).toEqual(['fixture_consent=reject']);
  });

  it('flags a banner that the keyboard cannot reach or answer, then clicks it', () => {
    const r = get('keyboard');
    expect(r.consent[0]).toMatchObject({ dismissedBy: 'click', tabStops: null });
    expect(issuesOf(r, 'consent-keyboard-reach')).toHaveLength(1);
    expect(issuesOf(r, 'consent-keyboard-dismiss')[0]?.criteria).toEqual(['2.1.1']);
    expect(later(r)).toEqual(['fixture_consent=reject']);
  });

  it('answers a banner inside an iframe', () => {
    const r = get('iframe');
    expect(r.consent[0]).toMatchObject({ platform: 'Sourcepoint', dismissedBy: 'keyboard' });
    expect(r.consent[0]?.selector).toContain(' >>> ');
    expect(later(r)).toEqual(['fixture_consent=reject']);
  });

  it('never answers a "consent or pay" banner', () => {
    const r = get('pay');
    expect(r.consent[0]?.dismissedBy).toBe('hidden');
    expect(r.consent[0]?.note).toMatch(/consent or pay/);
    expect(later(r)).toEqual(['fixture_consent=none']);
  });

  it('accepts all with --consent accept', () => {
    expect(get('accept').consent[0]).toMatchObject({
      dismissedBy: 'keyboard',
      control: 'Accept all',
    });
    expect(later(get('accept'))).toEqual(['fixture_consent=accept']);
  });

  it('hides the banner without answering it with --consent hide', () => {
    expect(get('hide').consent[0]?.dismissedBy).toBe('hidden');
    expect(later(get('hide'))).toEqual(['fixture_consent=none']);
    expect(get('hide').settings.consent.mode).toBe('hide');
  });

  it('leaves the banner in place with --consent leave, auditing it once', () => {
    const r = get('leave');
    expect(r.consent[0]?.dismissedBy).toBe('left');
    const logo = issuesOf(r, 'image-alt');
    expect(logo).toHaveLength(1);
    expect(logo[0]?.component).toBe('consent banner');
  });

  it('audits a pop-up named with --dismiss, then closes it with the keyboard', () => {
    const r = get('popup');
    expect(r.consent[0]?.found).toBe(false);
    expect(r.consent[0]?.popups).toEqual([{ selector: '#close-newsletter', closedBy: 'keyboard' }]);
    const field = issuesOf(r, 'label');
    expect(field).toHaveLength(1);
    expect(field[0]?.component).toBe('pop-up');
  });

  it('writes results that match the published JSON Schema', () => {
    const schema = JSON.parse(
      readFileSync(new URL('../schema/results.v1.json', import.meta.url), 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    addFormats.default(ajv);
    const validate = ajv.compile(schema);
    for (const [name, r] of Object.entries(runs)) {
      const json = JSON.parse(JSON.stringify(r)) as unknown;
      expect(validate(json), `${name}: ${JSON.stringify(validate.errors, null, 2)}`).toBe(true);
    }
  });
});
