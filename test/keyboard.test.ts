import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Ajv2020 } from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { Issue, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// The keyboard walk (SCANNER.md section 6).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-keyboard-'));
  results = await scan({
    urls: ['/keyboard/focus.html', '/keyboard/trap.html', '/keyboard/loop.html', '/'].map(
      (p) => server.origin + p,
    ),
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
  });
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

const on = (page: number, rule: string): Issue | undefined =>
  results.issues.find((i) => i.page === page && i.ruleId === rule && !i.pages);

describe('keyboard walk', () => {
  it('records the focus order on desktop, with a numbered screenshot', () => {
    const desktop = results.pages[0]?.states.find((s) => s.state === 'desktop');
    const order = desktop?.focusOrder;
    expect(order?.complete).toBe(true);
    expect(order?.sequence.map((s) => s.label)).toEqual([
      'skip to main content',
      'home',
      'plain button',
      'hidden link',
      'covered link',
    ]);
    expect(order?.screenshot).toBe('evidence/page-01-desktop-focus-order.png');
    expect(existsSync(join(outDir, order?.screenshot ?? 'none'))).toBe(true);
    // Not on mobile.
    const mobile = results.pages[0]?.states.find((s) => s.state === 'mobile');
    expect(mobile?.focusOrder).toBeUndefined();
  });

  it('reports focus that is not visible, on hidden elements and covered', () => {
    expect(on(1, 'focus-not-visible')?.nodes.map((n) => n.selector)).toEqual([
      '#main > p:nth-of-type(2) > button',
    ]);
    expect(on(1, 'focus-hidden-element')?.nodes.map((n) => n.html)).toEqual([
      '<a class="offscreen" href="/images.html">',
    ]);
    const covered = on(1, 'focus-obscured');
    expect(covered?.nodes.map((n) => n.html)).toEqual(['<a class="shown" href="/links.html">']);
    expect(covered?.nodes[0]?.summary).toBe(
      'With focus, this element was entirely covered by fixed or sticky content: "fixed footer" (html > body > div).',
    );
    for (const id of ['focus-not-visible', 'focus-hidden-element', 'focus-obscured']) {
      const issue = on(1, id);
      expect(issue?.engine).toBe('acessivo-scanner');
      expect(issue?.outcome).toBe('needs-review');
      expect(issue?.states).toEqual(['desktop']);
    }
  });

  it('reports a clickable element that cannot take focus', () => {
    const pointer = on(1, 'pointer-only');
    expect(pointer?.nodes.map((n) => n.html)).toEqual([
      `<div class="clickable" onclick="this.textContent = 'Clicked'">`,
    ]);
    expect(pointer?.criteria).toEqual(['2.1.1']);
  });

  it('reports focus that stops moving', () => {
    const trap = on(2, 'keyboard-trap');
    expect(trap?.nodes.map((n) => n.selector)).toEqual(['#code']);
    expect(trap?.nodes[0]?.summary).toBe('Pressing Tab three times left focus on this element.');
    expect(results.pages[1]?.states[0]?.focusOrder).toMatchObject({
      complete: false,
      trapped: true,
    });
  });

  it('reports focus that goes round a few elements', () => {
    const trap = on(3, 'keyboard-trap');
    expect(trap?.nodes.map((n) => n.selector)).toEqual(['#first', '#last']);
    expect(trap?.nodes[0]?.summary).toContain('round 2 elements');
  });

  it('reports nothing on a page that works with the keyboard', () => {
    expect(results.issues.filter((i) => i.page === 4)).toEqual([]);
    expect(results.pages[3]?.states[0]?.focusOrder?.complete).toBe(true);
  });

  it('counts the criteria it tests as tested, within the scope', () => {
    for (const id of ['2.1.1', '2.1.2', '2.4.7', '2.4.11']) {
      expect(results.criteria.find((c) => c.id === id)?.status).not.toBe('not-tested');
    }
    expect(results.engines.map((e) => e.name)).toContain('acessivo-scanner');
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
});

describe('keyboard walk with WCAG 2.1', () => {
  it('leaves out focus-obscured, whose criterion is new in WCAG 2.2', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-keyboard-21-'));
    try {
      const r = await scan({
        urls: [`${server.origin}/keyboard/focus.html`],
        outDir: dir,
        depth: 0,
        delayMs: 0,
        waitAfterLoadMs: 0,
        states: [],
        screenshots: false,
        wcagVersion: '2.1',
      });
      const rules = r.issues.map((i) => i.ruleId);
      expect(rules).toContain('focus-not-visible');
      expect(rules).not.toContain('focus-obscured');
      expect(r.pages[0]?.states[0]?.focusOrder?.screenshot).toBeUndefined();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
