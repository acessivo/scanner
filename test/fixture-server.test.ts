import { readdirSync, readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { fixtureRoot, resolveFixturePath, startFixtureServer } from './fixture-server.js';
import type { FixtureServer } from './fixture-server.js';

let server: FixtureServer;

beforeAll(async () => {
  server = await startFixtureServer();
});

afterAll(async () => {
  await server.close();
});

describe('fixture server', () => {
  it('serves the home page as HTML', async () => {
    const res = await fetch(`${server.origin}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(await res.text()).toContain('<h1>Accessible home page</h1>');
  });

  it('serves stylesheets and images with their types', async () => {
    const css = await fetch(`${server.origin}/styles.css`);
    expect(css.headers.get('content-type')).toBe('text/css; charset=utf-8');
    const svg = await fetch(`${server.origin}/pixel.svg`);
    expect(svg.headers.get('content-type')).toBe('image/svg+xml');
  });

  it('names its own origin in robots.txt and the sitemap', async () => {
    const robots = await (await fetch(`${server.origin}/robots.txt`)).text();
    expect(robots).toContain(`Sitemap: ${server.origin}/sitemap.xml`);
    const sitemap = await (await fetch(`${server.origin}/sitemap.xml`)).text();
    expect(sitemap).toContain(`<loc>${server.origin}/orphan.html</loc>`);
  });

  it('answers 404 for a missing page', async () => {
    const res = await fetch(`${server.origin}/missing.html`);
    expect(res.status).toBe(404);
  });

  it('never resolves a path outside the fixture root', () => {
    expect(resolveFixturePath('/../package.json')).toBeUndefined();
    expect(resolveFixturePath('/%2e%2e/package.json')).toBeUndefined();
    expect(resolveFixturePath('/%E0%A4%A')).toBeUndefined();
    expect(resolveFixturePath('/images.html?x=1')).toBe(resolveFixturePath('/images.html'));
  });
});

describe('expected results', () => {
  const expected = JSON.parse(
    readFileSync(new URL('../fixtures/expected.json', import.meta.url), 'utf8'),
  ) as Record<string, string[]>;

  it('lists every page of the fixture site, except the ones robots.txt disallows, bot challenges, cookie banners, page markers, site-wide, keyboard, layout, content and manual guidelines pages', () => {
    const pages = readdirSync(fixtureRoot, { recursive: true, encoding: 'utf8' })
      .map((f) => f.replaceAll('\\', '/'))
      .filter(
        (f) =>
          f.endsWith('.html') &&
          !/^(private|blocked|consent|markers|sitewide|keyboard|layout|content|manual)\//.test(f),
      )
      .map((f) => `/${f.replace(/(^|\/)index\.html$/, '$1')}`)
      .sort();
    expect(Object.keys(expected).sort()).toEqual(pages);
  });

  it('marks each expected rule in the page source', () => {
    for (const [page, rules] of Object.entries(expected)) {
      const file = resolveFixturePath(page);
      expect(file).toBeDefined();
      const html = readFileSync(file ?? '', 'utf8');
      for (const rule of rules) expect(html, `${page} ${rule}`).toContain(`${rule} (`);
    }
  });
});
