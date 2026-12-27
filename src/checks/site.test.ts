import { describe, expect, it } from 'vitest';

import type { PageFacts } from './content.js';
import { siteChecks } from './site.js';

const all = (): boolean => true;

function facts(over: Partial<PageFacts> & { path: string }): PageFacts {
  return { title: 'Page', titleHtml: '<title>Page</title>', navs: [], controls: [], ...over };
}

const nav = (paths: string[], name = 'main'): PageFacts['navs'][number] => ({
  selector: 'nav',
  html: '<nav aria-label="Main">',
  name,
  index: 0,
  links: paths.map((path) => ({ path, text: path })),
});

describe('siteChecks', () => {
  it('reports pages that share a title, but not one page reached twice', () => {
    const r = siteChecks(
      [
        { number: 1, facts: facts({ path: '/a', title: 'Shop' }) },
        { number: 2, facts: facts({ path: '/b', title: ' Shop ' }) },
        { number: 3, facts: facts({ path: '/c', title: 'Contact' }) },
        { number: 4, facts: facts({ path: '/c', title: 'Contact' }) },
      ],
      all,
    );
    expect([...r.issues.keys()]).toEqual([1, 2]);
    expect(r.issues.get(1)?.[0]?.ruleId).toBe('page-title-duplicate');
  });

  it('compares each navigation with the first page that has it', () => {
    const r = siteChecks(
      [
        { number: 1, facts: facts({ path: '/', title: 'A' }) },
        {
          number: 2,
          facts: facts({ path: '/x', title: 'B', navs: [nav(['/', '/a', '/b', '/c'])] }),
        },
        // Extra and missing links are fine; only the order of shared links counts.
        {
          number: 3,
          facts: facts({ path: '/y', title: 'C', navs: [nav(['/', '/a', '/new', '/b'])] }),
        },
        {
          number: 4,
          facts: facts({ path: '/z', title: 'D', navs: [nav(['/', '/b', '/a', '/c'])] }),
        },
      ],
      all,
    );
    expect([...r.issues.keys()]).toEqual([4]);
    expect(r.issues.get(4)?.[0]?.nodes[0]?.summary).toBe(
      'This navigation ("main") lists the links it shares with page 2 in another order. There: /, /a, /b, /c. Here: /, /b, /a, /c.',
    );
  });

  it('does not match navigations with other names or few shared links', () => {
    const r = siteChecks(
      [
        { number: 1, facts: facts({ path: '/', title: 'A', navs: [nav(['/a', '/b', '/c'])] }) },
        {
          number: 2,
          facts: facts({ path: '/x', title: 'B', navs: [nav(['/c', '/b', '/a'], 'footer')] }),
        },
        { number: 3, facts: facts({ path: '/y', title: 'C', navs: [nav(['/z', '/y', '/a'])] }) },
      ],
      all,
    );
    expect(r.issues.size).toBe(0);
  });

  it('reports a repeated link named differently from most pages', () => {
    const link = (name: string): PageFacts['controls'][number] => ({
      selector: 'footer > a',
      html: '<a href="/accessibility">',
      target: '/accessibility',
      name,
    });
    const r = siteChecks(
      [
        {
          number: 1,
          facts: facts({ path: '/', title: 'A', controls: [link('accessibility statement')] }),
        },
        {
          number: 2,
          facts: facts({ path: '/x', title: 'B', controls: [link('accessibility statement')] }),
        },
        { number: 3, facts: facts({ path: '/y', title: 'C', controls: [link('accessibility')] }) },
      ],
      all,
    );
    expect([...r.issues.keys()]).toEqual([3]);
    expect(r.issues.get(3)?.[0]?.ruleId).toBe('consistent-identification');
  });

  it('needs two pages, and leaves out criteria outside the scope', () => {
    expect(siteChecks([{ number: 1, facts: facts({ path: '/' }) }], all).applied).toEqual([]);
    const r = siteChecks(
      [
        { number: 1, facts: facts({ path: '/a' }) },
        { number: 2, facts: facts({ path: '/b' }) },
      ],
      (c) => c !== '2.4.2',
    );
    expect(r.applied).toEqual(['consistent-navigation', 'consistent-identification']);
    expect(r.issues.size).toBe(0);
  });
});
