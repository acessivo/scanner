import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { scan } from '../src/index.js';
import type { Issue, ScanResults } from '../src/index.js';
import { startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

// Motion, skip link, title, language and site checks (SCANNER.md section 6).

let server: FixtureServer;
let outDir: string;
let results: ScanResults;

const PAGES = [
  'motion',
  'skip',
  'language',
  'wrong-lang',
  'site-1',
  'site-2',
  'site-3',
  '../index',
];

beforeAll(async () => {
  server = await startFixtureServer();
  outDir = mkdtempSync(join(tmpdir(), 'acessivo-content-'));
  results = await scan({
    urls: PAGES.map((p) => new URL(`/content/${p}.html`, server.origin).href),
    outDir,
    depth: 0,
    delayMs: 0,
    waitAfterLoadMs: 0,
    states: [],
  });
}, 120_000);

afterAll(async () => {
  await server.close();
  rmSync(outDir, { recursive: true, force: true });
});

const find = (rule: string): Issue[] => results.issues.filter((i) => i.ruleId === rule);
const selectors = (rule: string): string[] =>
  find(rule).flatMap((i) => i.nodes.map((n) => n.selector));

describe('page checks', () => {
  it('reports sound set to play on its own, and moving content', () => {
    expect(selectors('autoplay-audio')).toEqual(['#sound']);
    expect(find('autoplay-audio')[0]?.criteria).toEqual(['1.4.2']);
    expect(selectors('moving-content')).toEqual(['#spinner', '#news']);
    expect(find('moving-content')[0]?.nodes[1]?.summary).toBe(
      'These slides changed on their own within 3 seconds. No pause or stop button was found near them.',
    );
  });

  it('reports a skip link to nowhere and a default title', () => {
    expect(find('skip-link-target')[0]?.nodes[0]?.html).toBe(
      '<a class="skip-link" href="#content">',
    );
    expect(find('page-title-generic')[0]?.nodes[0]?.summary).toBe(
      'The page title "React App" does not describe this page or its purpose.',
    );
  });

  it('reports a passage in another language, and a page language that does not match', () => {
    expect(selectors('language-of-parts')).toEqual(['#unmarked']);
    expect(find('language-of-parts')[0]?.page).toBe(3);
    const page = find('page-language-mismatch');
    expect(page.map((i) => i.page)).toEqual([4]);
    expect(page[0]?.nodes[0]?.summary).toBe(
      'The page says its language is pt (Portuguese), but most of its main text looks like English.',
    );
  });
});

describe('site checks', () => {
  it('groups pages that share a title into one site-wide issue', () => {
    const dup = find('page-title-duplicate');
    expect(dup).toHaveLength(1);
    expect(dup[0]?.pages).toEqual([6, 7]);
  });

  it('reports navigation in another order, and a link named differently', () => {
    expect(find('consistent-navigation').map((i) => i.page)).toEqual([6]);
    expect(find('consistent-identification').map((i) => i.page)).toEqual([7]);
    expect(find('consistent-identification')[0]?.nodes[0]?.summary).toBe(
      'This link to /accessibility.html is named "accessibility" here, but "accessibility statement" on 3 other pages of the sample.',
    );
  });

  it('counts site issues in the page results', () => {
    expect(results.pages[6]?.needsReview).toBeGreaterThanOrEqual(2);
  });

  it('reports nothing on a page with none of these problems', () => {
    expect(results.issues.filter((i) => i.page === 8 && !i.pages)).toEqual([]);
  });

  it('counts the criteria it tests as tested', () => {
    for (const id of ['1.4.2', '2.2.2', '2.4.1', '2.4.2', '3.1.1', '3.1.2', '3.2.3', '3.2.4']) {
      expect(results.criteria.find((c) => c.id === id)?.status).not.toBe('not-tested');
    }
  });
});
