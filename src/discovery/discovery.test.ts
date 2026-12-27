import { gzipSync } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { outlinePage, resolveLink } from './html.js';
import { parseRobots } from './robots.js';
import { COMMON_PAGES, seededRandom, selectSample, templateOf } from './sample.js';
import type { Candidate } from './sample.js';
import { createScope } from './scope.js';
import { maybeGunzip, parseSitemap } from './sitemap.js';

describe('parseRobots', () => {
  it('uses the most specific group for the scanner, not "*"', () => {
    const robots = parseRobots(
      [
        'User-agent: *',
        'Disallow: /',
        '',
        'User-agent: AcessivoScanner',
        'Disallow: /private/',
      ].join('\n'),
    );
    expect(robots.matchedAgent).toBe('acessivoscanner');
    expect(robots.isAllowed('/')).toBe(true);
    expect(robots.isAllowed('/private/page')).toBe(false);
  });

  it('falls back to "*", and allows everything with no matching group', () => {
    expect(parseRobots('User-agent: *\nDisallow: /a').isAllowed('/a/b')).toBe(false);
    expect(parseRobots('User-agent: Googlebot\nDisallow: /').isAllowed('/a')).toBe(true);
    expect(parseRobots('').isAllowed('/a')).toBe(true);
  });

  it('lets the longest rule win, and Allow win a tie', () => {
    const robots = parseRobots(
      'User-agent: *\nDisallow: /shop\nAllow: /shop/help\nDisallow: /x\nAllow: /x',
    );
    expect(robots.isAllowed('/shop/cart')).toBe(false);
    expect(robots.isAllowed('/shop/help/returns')).toBe(true);
    expect(robots.isAllowed('/x')).toBe(true);
  });

  it('supports * and $ in rules, and matches query strings', () => {
    const robots = parseRobots('User-agent: *\nDisallow: /*.pdf$\nDisallow: /*?sort=');
    expect(robots.isAllowed('/report.pdf')).toBe(false);
    expect(robots.isAllowed('/report.pdf.html')).toBe(true);
    expect(robots.isAllowed('/list?sort=asc')).toBe(false);
    expect(robots.isAllowed('/list?page=2')).toBe(true);
  });

  it('treats an empty Disallow as allowing everything, and always allows /robots.txt', () => {
    expect(parseRobots('User-agent: *\nDisallow:').isAllowed('/a')).toBe(true);
    expect(parseRobots('User-agent: *\nDisallow: /').isAllowed('/robots.txt')).toBe(true);
  });

  it('groups consecutive user-agent lines, and reads sitemaps and crawl delays', () => {
    const robots = parseRobots(
      'User-agent: other\nUser-agent: acessivo\nCrawl-delay: 4\nDisallow: /a # comment\nSitemap: https://a.example/s.xml',
    );
    expect(robots.isAllowed('/a')).toBe(false);
    expect(robots.crawlDelay).toBe(4);
    expect(robots.sitemaps).toEqual(['https://a.example/s.xml']);
  });

  it('compares non ASCII paths with their percent-encoded form', () => {
    const robots = parseRobots('User-agent: *\nDisallow: /café');
    expect(robots.isAllowed('/caf%C3%A9/menu')).toBe(false);
    expect(robots.isAllowed('/caf%c3%a9')).toBe(false);
  });
});

describe('outlinePage', () => {
  const base = 'https://a.example/dir/page.html';

  it('finds links with their text and region', () => {
    const outline = outlinePage(
      `<html><head><title>T &amp; c</title></head><body>
      <header><a href="/">Home</a><nav><a href="/about">About <b>us</b></a></nav></header>
      <div role="navigation"><a href="other.html">Other</a></div>
      <main><a href="#top">Top</a><a href="mailto:x@a.example">Mail</a><a href="/img"><img alt="Picture"></a></main>
      <footer><a href="/privacy" aria-label="Privacy policy">P</a></footer>
      <a href="https://b.example/x#frag">Elsewhere</a></body></html>`,
      base,
    );
    expect(outline.title).toBe('T & c');
    expect(outline.links).toEqual([
      { url: 'https://a.example/', text: 'Home', region: 'header' },
      { url: 'https://a.example/about', text: 'About us', region: 'navigation' },
      { url: 'https://a.example/dir/other.html', text: 'Other', region: 'navigation' },
      { url: 'https://a.example/img', text: 'Picture', region: 'main' },
      { url: 'https://a.example/privacy', text: 'Privacy policy', region: 'footer' },
      { url: 'https://b.example/x', text: 'Elsewhere', region: 'other' },
    ]);
    expect(outline.structure).toBe('header nav main footer');
  });

  it('ignores links in scripts, comments and templates, and rel=nofollow links', () => {
    const outline = outlinePage(
      `<!-- <a href="/c">c</a> --><script>var s = '<a href="/s">s</a>';</script>
      <template><a href="/t">t</a></template><a rel="nofollow" href="/n">n</a><a href="/ok">ok</a>`,
      base,
    );
    expect(outline.links.map((l) => l.url)).toEqual(['https://a.example/ok']);
  });

  it('honours <base href> and robots meta nofollow', () => {
    const outline = outlinePage(
      '<base href="https://a.example/other/"><meta name="robots" content="noindex, nofollow"><a href="x">x</a>',
      base,
    );
    expect(outline.links[0]?.url).toBe('https://a.example/other/x');
    expect(outline.nofollow).toBe(true);
  });

  it('resolves only http and https links', () => {
    expect(resolveLink('javascript:void(0)', base)).toBeUndefined();
    expect(resolveLink('tel:123', base)).toBeUndefined();
    expect(resolveLink(' ../a?b=1#c ', base)).toBe('https://a.example/a?b=1');
  });
});

describe('parseSitemap', () => {
  it('reads page URLs from a urlset and sitemaps from an index', () => {
    expect(
      parseSitemap(
        '<urlset><url><loc> https://a.example/a?x=1&amp;y=2 </loc></url><url><loc>not a url</loc></url></urlset>',
      ),
    ).toEqual({ urls: ['https://a.example/a?x=1&y=2'], sitemaps: [] });
    expect(
      parseSitemap(
        '<sm:sitemapindex><sm:sitemap><sm:loc><![CDATA[https://a.example/s2.xml]]></sm:loc></sm:sitemap></sm:sitemapindex>',
      ),
    ).toEqual({ urls: [], sitemaps: ['https://a.example/s2.xml'] });
  });

  it('decompresses gzip sitemaps', () => {
    const xml = '<urlset><url><loc>https://a.example/</loc></url></urlset>';
    expect(maybeGunzip(gzipSync(xml)).toString('utf8')).toBe(xml);
    expect(maybeGunzip(Buffer.from(xml)).toString('utf8')).toBe(xml);
  });
});

describe('createScope', () => {
  const scope = createScope(['https://a.example/start'], [], ['/admin/*']);

  it('keeps to the start origins, without actions, files or exclusions', () => {
    expect(scope.check('https://a.example/about')).toBeUndefined();
    expect(scope.check('https://b.example/')).toBe('other-origin');
    expect(scope.check('http://a.example/')).toBe('other-origin');
    expect(scope.check('https://a.example/admin/users')).toBe('excluded');
    expect(scope.check('https://a.example/files/report.PDF')).toBe('file');
    expect(scope.check('https://a.example/account/logout')).toBe('action');
    expect(scope.check('https://a.example/cart?action=delete&id=1')).toBe('action');
    expect(scope.check('https://a.example/item/remove')).toBe('action');
    // Words that only contain an action word are not actions.
    expect(scope.check('https://a.example/removals-and-storage')).toBeUndefined();
  });

  it('with includes, keeps only matching URLs, on any origin they name', () => {
    const blog = createScope(
      ['https://a.example/'],
      ['/blog/*', 'https://docs.example/*'],
      ['/blog/drafts/*'],
    );
    expect(blog.check('https://a.example/blog/post')).toBeUndefined();
    expect(blog.check('https://a.example/about')).toBe('not-included');
    expect(blog.check('https://docs.example/guide')).toBeUndefined();
    expect(blog.check('https://c.example/')).toBe('other-origin');
    expect(blog.check('https://a.example/blog/drafts/x')).toBe('excluded');
  });

  it('rejects patterns that are neither paths nor URLs', () => {
    expect(() => createScope(['https://a.example/'], ['blog/*'], [])).toThrow(/start with \//);
  });
});

function candidate(url: string, fields: Partial<Candidate> = {}): Candidate {
  return {
    url,
    depth: 1,
    given: false,
    home: false,
    regions: new Set(),
    linkTexts: new Set(),
    fromSitemap: false,
    ...fields,
  };
}

describe('templateOf', () => {
  it('groups deeper pages by folder, with identifiers as placeholders', () => {
    expect(templateOf(candidate('https://a.example/blog/one'))).toBe('URL pattern /blog/*');
    expect(templateOf(candidate('https://a.example/shop/42/reviews'))).toBe(
      'URL pattern /shop/:number/*',
    );
  });

  it('groups top level pages by structure when known', () => {
    expect(templateOf(candidate('https://a.example/about', { structure: 'header main' }))).toBe(
      'layout with header, main',
    );
    expect(templateOf(candidate('https://a.example/about'))).toBe('URL pattern /about');
  });
});

describe('selectSample', () => {
  const site = 'https://a.example';
  const candidates = [
    candidate(`${site}/`, { depth: 0, given: true, home: true, structure: 'header main' }),
    candidate(`${site}/help/accessibility`, { linkTexts: new Set(['Accessibility']) }),
    candidate(`${site}/get-in-touch`, {
      regions: new Set(['footer']),
      linkTexts: new Set(['Contact us']),
    }),
    candidate(`${site}/about`, { regions: new Set(['navigation']), structure: 'header main' }),
    ...[1, 2, 3, 4, 5].map((n) => candidate(`${site}/news/${String(n)}`, { depth: 2 })),
    ...[1, 2, 3].map((n) => candidate(`${site}/random-${String(n)}`, { depth: 2 })),
  ];

  it('starts with the start pages, then common pages, templates and links', () => {
    const sample = selectSample(candidates, 6, seededRandom(1));
    const reasons = Object.fromEntries(sample.pages.map((p) => [p.url, p.reasons]));
    expect(sample.pages[0]?.url).toBe(`${site}/`);
    expect(reasons[`${site}/`]).toEqual([
      'start page',
      'home page',
      expect.stringMatching(/^one page of the layout with header, main \(2 pages found\)$/),
    ]);
    expect(reasons[`${site}/help/accessibility`]?.[0]).toBe('accessibility statement');
    expect(reasons[`${site}/get-in-touch`]).toEqual(['contact page', 'linked from the footer']);
    expect(reasons[`${site}/news/1`]).toEqual([
      'one page of the URL pattern /news/* (5 pages found)',
    ]);
    expect(sample.pages).toHaveLength(6);
    expect(sample.templates.find((t) => t.label === 'URL pattern /news/*')).toEqual({
      label: 'URL pattern /news/*',
      pages: 5,
      sampled: `${site}/news/1`,
    });
  });

  it('fills up with a random sample that the seed repeats', () => {
    const a = selectSample(candidates, 12, seededRandom(7)).pages.map((p) => p.url);
    const b = selectSample(candidates, 12, seededRandom(7)).pages.map((p) => p.url);
    expect(a).toEqual(b);
    expect(a).toHaveLength(12);
    const random = selectSample(candidates, 12, seededRandom(7)).pages.filter((p) =>
      p.reasons.includes('random sample'),
    );
    expect(random.length).toBeGreaterThan(0);
  });

  it('always keeps the given pages, even over the limit', () => {
    const given = [1, 2, 3].map((n) =>
      candidate(`${site}/g${String(n)}`, { depth: 0, given: true }),
    );
    expect(selectSample(given, 1, seededRandom(1), 'listed to scan').pages).toEqual(
      given.map((g) => ({ url: g.url, reasons: ['listed to scan'] })),
    );
  });

  it('knows common page words', () => {
    const kinds = (text: string): string[] =>
      COMMON_PAGES.filter((k) => k.pattern.test(text)).map((k) => k.reason);
    expect(kinds('/accessibility-statement')).toEqual(['accessibility statement']);
    expect(kinds('/pt/acessibilidade')).toEqual(['accessibility statement']);
    expect(kinds('/privacy-policy')).toEqual(['legal page']);
    expect(kinds('/sign-in')).toEqual(['sign-in page']);
  });
});

describe('seededRandom', () => {
  it('repeats for a seed and stays between 0 and 1', () => {
    const a = seededRandom(42);
    const b = seededRandom(42);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});
