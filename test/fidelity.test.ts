import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Browser fidelity (SCANNER.md section 5): the page must see an ordinary
// browser, set up as asked, and blocked pages must be detected.

let server: FixtureServer;
let outDir: string;
let results: ScanResults;

const common = { depth: 0, delayMs: 0, waitAfterLoadMs: 0, concurrency: 3 } as const;

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-fidelity-'));
  results = await scan({
    ...common,
    urls: [
      '/fidelity.html',
      '/echo/headers',
      '/lazy.html',
      '/blocked/challenge.html',
      '/blocked',
    ].map((p) => server.origin + p),
    outDir,
    locale: 'pt-PT',
    timezone: 'Europe/Lisbon',
  });
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

const page = (path: string) => results.pages.find((p) => p.url === server.origin + path);
const title = (path: string, state: string) =>
  page(path)?.states.find((s) => s.state === state)?.title ?? '';

describe('browser fidelity', () => {
  it('shows the page an ordinary browser on desktop, in the chosen locale and time zone', () => {
    const t = title('/fidelity.html', 'desktop');
    expect(t).toContain('headless=no');
    expect(t).toMatch(/brands=[^;]*Chromium/);
    expect(t).toContain('mobile=false');
    expect(t).toContain('language=pt-PT');
    expect(t).toContain('timezone=Europe/Lisbon');
    expect(t).toContain('screen=1366x768');
  });

  it('shows the page a phone in the mobile state', () => {
    const t = title('/fidelity.html', 'mobile');
    expect(t).toContain('headless=no');
    expect(t).toContain('mobile=true');
    expect(t).toContain('language=pt-PT');
    expect(t).toContain('screen=412x915');
  });

  it('sends matching headers: user agent, client hints and Accept-Language', () => {
    const desktop = title('/echo/headers', 'desktop');
    expect(desktop).toContain('accept-language=pt-PT');
    expect(desktop).toContain('sec-ch-ua-mobile=?0');
    expect(desktop).toMatch(/sec-ch-ua="Chromium"/);
    expect(desktop).not.toContain('Headless');
    expect(desktop).toMatch(
      /user-agent=Mozilla\/5\.0 .* Chrome\/\d+[\d.]* Safari\/537\.36 AcessivoScanner\//,
    );
    const mobile = title('/echo/headers', 'mobile');
    expect(mobile).toContain('sec-ch-ua-mobile=?1');
    expect(mobile).toMatch(/user-agent=.*Android.* Chrome\/\d+\.0\.0\.0 Mobile Safari/);
  });

  it('scrolls through the page so lazy content is audited', () => {
    const lazy = results.issues.find(
      (i) => i.page === page('/lazy.html')?.number && i.ruleId === 'image-alt',
    );
    expect(lazy?.nodes[0]?.selector).toBe('#lazy-no-alt');
    expect(lazy?.states).toEqual(['desktop', 'mobile']);
  });

  it('marks refused pages and bot challenges as blocked, with a screenshot, and audits neither', () => {
    const challenge = page('/blocked/challenge.html');
    expect(challenge?.status).toBe('blocked');
    expect(challenge?.error).toContain('bot challenge (title "Just a moment...")');
    const shot = challenge?.states[0]?.screenshot;
    expect(shot).toMatch(/-desktop-blocked\.png$/);
    expect(existsSync(join(outDir, shot ?? 'missing'))).toBe(true);
    const refused = page('/blocked');
    expect(refused?.status).toBe('blocked');
    expect(refused?.error).toContain('403');
    expect(results.issues.some((i) => i.page === challenge?.number)).toBe(false);
    expect(results.summary.pagesBlocked).toBe(2);
    expect(results.summary.pagesFailed).toBe(0);
  });

  it('records the browser set-up', () => {
    expect(results.browser).toMatchObject({ channel: 'chromium', headless: true });
    expect(results.browser.userAgent).not.toContain('Headless');
    expect(results.settings).toMatchObject({
      locale: 'pt-PT',
      timezone: 'Europe/Lisbon',
      scroll: true,
      viewport: { width: 1366, height: 768 },
    });
  });

  it('leaves lazy content out with scrolling turned off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'acessivo-noscroll-'));
    try {
      const r = await scan({
        ...common,
        urls: [`${server.origin}/lazy.html`],
        outDir: dir,
        states: [],
        scroll: false,
        screenshots: false,
      });
      expect(r.issues.filter((i) => i.ruleId === 'image-alt')).toEqual([]);
      expect(r.settings.scroll).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
