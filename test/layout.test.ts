import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { Issue, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// The layout checks (SCANNER.md section 6).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-layout-'));
  results = await scan({
    urls: [
      '/layout/wide.html',
      '/layout/table.html',
      '/layout/clipped.html',
      '/layout/orientation.html',
      '/',
    ].map((p) => server.origin + p),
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

const own = (page: number): Issue[] =>
  results.issues.filter((i) => i.page === page && i.engine === 'acessivo-scanner');
const on = (page: number, rule: string): Issue | undefined =>
  own(page).find((i) => i.ruleId === rule);

describe('layout checks', () => {
  it('fails a page that scrolls sideways at 320 pixels, naming the element', () => {
    const issue = on(1, 'reflow-scroll');
    expect(issue?.outcome).toBe('fail');
    expect(issue?.criteria).toEqual(['1.4.10']);
    expect(issue?.states).toEqual(['desktop']);
    expect(issue?.nodes.map((n) => n.selector)).toEqual(['#main > div']);
    expect(issue?.nodes[0]?.summary).toMatch(
      /^At 320 CSS pixels wide, the page is \d+ pixels wide and scrolls sideways; this element reaches \d+ pixels\.$/,
    );
    expect(existsSync(join(outDir, issue?.nodes[0]?.screenshot ?? 'none'))).toBe(true);
  });

  it('asks to review a wide data table, which WCAG allows to scroll', () => {
    const issue = on(2, 'reflow-scroll');
    expect(issue?.outcome).toBe('needs-review');
    expect(issue?.nodes.map((n) => n.selector)).toEqual(['#main > table']);
    expect(issue?.nodes[0]?.summary).toContain('two-dimensional layout');
  });

  it('reports text cut off at 320 pixels, at 200 percent zoom and with text spacing', () => {
    expect(on(3, 'reflow-clipped')?.nodes.map((n) => n.selector)).toEqual(['#box']);
    expect(on(3, 'resize-text-clipped')?.nodes.map((n) => n.selector)).toEqual(['#box']);
    expect(on(3, 'text-spacing-clipped')?.nodes.map((n) => n.selector)).toEqual(['#tight']);
    for (const i of own(3)) expect(i.outcome).toBe('needs-review');
    expect(on(3, 'resize-text-clipped')?.criteria).toEqual(['1.4.4']);
    expect(on(3, 'text-spacing-clipped')?.criteria).toEqual(['1.4.12']);
  });

  it('reports a page locked to portrait, on mobile', () => {
    const issue = on(4, 'orientation-locked');
    expect(issue?.states).toEqual(['mobile']);
    expect(issue?.criteria).toEqual(['1.3.4']);
    expect(issue?.nodes.map((n) => n.selector)).toEqual(['#rotate']);
    expect(issue?.nodes[0]?.summary).toBe(
      'In landscape, the page asks to turn the device: "Please rotate your device to portrait mode.".',
    );
  });

  it('reports nothing on a page that reflows, and puts the page back', () => {
    expect(own(5)).toEqual([]);
    const desktop = results.pages[4]?.states.find((s) => s.state === 'desktop');
    expect(desktop?.status).toBe('scanned');
  });

  it('counts the criteria it tests as tested', () => {
    for (const id of ['1.3.4', '1.4.4', '1.4.10', '1.4.12']) {
      expect(results.criteria.find((c) => c.id === id)?.status).not.toBe('not-tested');
    }
  });
});

describe('layout checks with WCAG 2.0', () => {
  it('leave out reflow, text spacing and orientation, new in WCAG 2.1', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-layout-20-'));
    try {
      const r = await scan({
        urls: ['/layout/wide.html', '/layout/clipped.html', '/layout/orientation.html'].map(
          (p) => server.origin + p,
        ),
        outDir: dir,
        depth: 0,
        delayMs: 0,
        waitAfterLoadMs: 0,
        screenshots: false,
        wcagVersion: '2.0',
      });
      const rules = r.issues.map((i) => i.ruleId);
      expect(rules).toContain('resize-text-clipped');
      for (const id of [
        'reflow-scroll',
        'reflow-clipped',
        'text-spacing-clipped',
        'orientation-locked',
      ]) {
        expect(rules).not.toContain(id);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 90_000);
});
