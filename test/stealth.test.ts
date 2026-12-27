import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// --stealth through playwright-extra, installed here as development
// dependencies (SCANNER.md section 5, "Optional plugins"). These tests run
// the real packages against the pinned Playwright version.

let server: FixtureServer;
const dirs: string[] = [];
let stealth: ScanResults;
let plain: ScanResults;

async function run(options: { stealth?: boolean }): Promise<ScanResults> {
  const outDir = mkdtempSync(join(tmpdir(), 'acessivo-stealth-'));
  dirs.push(outDir);
  return scan({
    urls: ['/fidelity.html', '/echo/headers'].map((p) => server.origin + p),
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: [],
    locale: 'pt-PT',
    ...options,
  });
}

beforeAll(async () => {
  server = await startFixtureServer();
  [stealth, plain] = await Promise.all([run({ stealth: true }), run({})]);
}, 120_000);

afterAll(async () => {
  await server.close();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const title = (r: ScanResults, path: string) =>
  r.pages.find((p) => p.url === server.origin + path)?.states[0]?.title ?? '';

describe('--stealth', () => {
  it('removes navigator.webdriver, which the plain browser shows', () => {
    expect(title(plain, '/fidelity.html')).toContain('webdriver=true');
    expect(title(stealth, '/fidelity.html')).toContain('webdriver=false');
  });

  it("keeps the scanner's user agent, client hints and chosen language", () => {
    const t = title(stealth, '/fidelity.html');
    expect(t).toContain('headless=no');
    expect(t).toContain('language=pt-PT');
    const headers = title(stealth, '/echo/headers');
    expect(headers).toMatch(/user-agent=Mozilla\/5\.0 .*Chrome\/.*AcessivoScanner\//);
    expect(headers).toContain('accept-language=pt-PT');
    expect(headers).not.toContain('HeadlessChrome');
  });

  it('records stealth and the plugin versions in the results', () => {
    expect(stealth.browser.stealth).toBe(true);
    expect(stealth.browser.plugins.map((p) => p.name)).toEqual([
      'playwright-extra',
      'puppeteer-extra-plugin-stealth',
    ]);
    expect(plain.browser.stealth).toBe(false);
    expect(plain.browser.plugins).toEqual([]);
  });
});

describe('launch', () => {
  it("uses the library user's own launcher, and refuses it with the scanner's browser options", async () => {
    const outDir = mkdtempSync(join(tmpdir(), 'acessivo-launch-'));
    dirs.push(outDir);
    let started = 0;
    const r = await scan({
      urls: [`${server.origin}/`],
      outDir,
      depth: 0,
      delayMs: 0,
      states: [],
      launch: () => {
        started += 1;
        return chromium.launch();
      },
    });
    expect(started).toBe(1);
    expect(r.browser.channel).toBe('custom');
    expect(r.pages[0]?.status).toBe('scanned');
    await expect(
      scan({ urls: [`${server.origin}/`], outDir, launch: () => chromium.launch(), stealth: true }),
    ).rejects.toThrow(/launch cannot be combined with stealth/);
  });
});
