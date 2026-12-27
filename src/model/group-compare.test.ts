import { describe, expect, it } from 'vitest';

import { hasFailingIssue } from '../exit-codes.js';
import { asComparableResults, compare } from './compare.js';
import type { ComparableResults } from './compare.js';
import { issueFingerprint, nodeFingerprint } from './fingerprint.js';
import { groupSiteWide } from './group.js';
import { orderIssues } from './summary.js';
import { RESULTS_SCHEMA_VERSION } from './types.js';
import type { Issue, PageResult, StateName } from './types.js';

type Placed = Omit<Issue, 'id'>;

const url = (page: number): string => `https://example.com/p${String(page)}`;

function placed(
  page: number,
  nodes: { selector: string; html?: string; states?: StateName[] }[],
  over: Partial<Placed> = {},
): Placed {
  const base = {
    engine: 'axe-core',
    ruleId: 'image-alt',
    outcome: 'fail' as const,
    criteria: ['1.1.1'],
    ...over,
  };
  const fingerprint = issueFingerprint(
    base.engine,
    base.ruleId,
    base.outcome,
    base.criteria,
    url(page),
  );
  return {
    fingerprint,
    impact: 'critical',
    bestPractice: false,
    page,
    pageUrl: url(page),
    states: ['desktop'],
    description: 'Images must have alternative text',
    help: 'Images must have alternative text',
    helpUrl: 'https://dequeuniversity.com/rules/axe/4.10/image-alt',
    ...base,
    ...over,
    nodes: nodes.map((n) => ({
      selector: n.selector,
      html: n.html ?? `<img src="${n.selector}.png">`,
      summary: 'Fix this',
      states: n.states ?? ['desktop'],
      fingerprint: nodeFingerprint(fingerprint, n.selector),
    })),
  };
}

const pageUrls = new Map([1, 2, 3, 4].map((n) => [n, url(n)]));

describe('groupSiteWide', () => {
  it('groups an element reported on several pages into one site-wide issue', () => {
    const out = groupSiteWide(
      [
        placed(1, [{ selector: 'header > img' }, { selector: '#hero' }]),
        placed(2, [{ selector: 'header > img', states: ['desktop', 'mobile'] }]),
        placed(3, [{ selector: 'header > img' }]),
      ],
      pageUrls,
    );
    const siteWide = out.filter((i) => i.pages);
    expect(siteWide).toHaveLength(1);
    expect(siteWide[0]?.pages).toEqual([1, 2, 3]);
    expect(siteWide[0]?.page).toBe(1);
    expect(siteWide[0]?.states).toEqual(['desktop', 'mobile']);
    expect(siteWide[0]?.nodes).toHaveLength(1);
    expect(siteWide[0]?.nodes[0]?.pages).toEqual([1, 2, 3]);
    // Pages 2 and 3 had only the shared element; page 1 keeps its own one.
    const pageIssues = out.filter((i) => !i.pages);
    expect(pageIssues).toHaveLength(1);
    expect(pageIssues[0]?.page).toBe(1);
    expect(pageIssues[0]?.nodes.map((n) => n.selector)).toEqual(['#hero']);
  });

  it('needs the same HTML as well as the same selector', () => {
    const out = groupSiteWide(
      [
        placed(1, [{ selector: 'main > p:nth-child(2)', html: '<p>One</p>' }]),
        placed(2, [{ selector: 'main > p:nth-child(2)', html: '<p>Two</p>' }]),
      ],
      pageUrls,
    );
    expect(out.every((i) => !i.pages)).toBe(true);
  });

  it('keeps different rules and outcomes apart', () => {
    const out = groupSiteWide(
      [
        placed(1, [{ selector: 'a.logo' }]),
        placed(2, [{ selector: 'a.logo' }], { outcome: 'needs-review' }),
        placed(1, [{ selector: 'a.logo' }], { ruleId: 'link-name', criteria: ['2.4.4'] }),
        placed(2, [{ selector: 'a.logo' }], { ruleId: 'link-name', criteria: ['2.4.4'] }),
      ],
      pageUrls,
    );
    const siteWide = out.filter((i) => i.pages);
    expect(siteWide.map((i) => i.ruleId)).toEqual(['link-name']);
    expect(out.filter((i) => !i.pages)).toHaveLength(2);
  });

  it('gives a site-wide issue a fingerprint without a page', () => {
    const a = groupSiteWide(
      [placed(1, [{ selector: 'header > img' }]), placed(2, [{ selector: 'header > img' }])],
      pageUrls,
    );
    const b = groupSiteWide(
      [placed(3, [{ selector: 'header > img' }]), placed(4, [{ selector: 'header > img' }])],
      pageUrls,
    );
    expect(a[0]?.fingerprint).toBe(b[0]?.fingerprint);
    expect(a[0]?.nodes[0]?.fingerprint).toBe(b[0]?.nodes[0]?.fingerprint);
  });

  it('orders site-wide issues first', () => {
    const grouped = groupSiteWide(
      [
        placed(1, [{ selector: '#x' }], { ruleId: 'aaa', criteria: ['1.1.1'] }),
        placed(1, [{ selector: 'footer a' }], { ruleId: 'link-name', criteria: ['2.4.4'] }),
        placed(2, [{ selector: 'footer a' }], { ruleId: 'link-name', criteria: ['2.4.4'] }),
      ],
      pageUrls,
    );
    const ordered = orderIssues(grouped);
    expect(ordered.map((i) => [i.id, i.ruleId])).toEqual([
      [1, 'link-name'],
      [2, 'aaa'],
    ]);
  });
});

function page(number: number, status: PageResult['status'] = 'scanned'): PageResult {
  return {
    number,
    url: url(number),
    reasons: ['random sample'],
    status,
    states: [],
    failures: 0,
    needsReview: 0,
  };
}

function results(pages: PageResult[], issues: Placed[], version = '0.2.0'): ComparableResults {
  return {
    schemaVersion: RESULTS_SCHEMA_VERSION,
    tool: {
      name: '@acessivo/scanner',
      version,
      homepage: 'https://acessivo.com',
      repository: 'https://github.com/acessivo/scanner',
    },
    startedAt: '2026-12-27T10:00:00.000Z',
    pages,
    issues: orderIssues(issues),
  };
}

describe('compare', () => {
  it('finds new, existing and fixed issues on pages both scans covered', () => {
    const before = results(
      [page(1), page(2)],
      [
        placed(1, [{ selector: '#a' }]),
        placed(2, [{ selector: '#gone' }], { ruleId: 'link-name', criteria: ['2.4.4'] }),
      ],
    );
    const after = results(
      [page(1), page(2)],
      [
        placed(1, [{ selector: '#a' }, { selector: '#b' }]),
        placed(2, [{ selector: '#c' }], { ruleId: 'label', criteria: ['1.3.1'] }),
      ],
    );
    const c = compare(before, after);
    const label = after.issues.find((i) => i.ruleId === 'label');
    const alt = after.issues.find((i) => i.ruleId === 'image-alt');
    expect(c.issues.find((i) => i.id === label?.id)).toMatchObject({
      status: 'new',
      newElements: 1,
    });
    expect(c.issues.find((i) => i.id === alt?.id)).toMatchObject({
      status: 'existing',
      newElements: 1,
    });
    expect(c.fixed.map((f) => f.ruleId)).toEqual(['link-name']);
    expect(c.fixed[0]?.pageUrls).toEqual([url(2)]);
    expect(c.counts).toEqual({
      new: 1,
      existing: 1,
      notCompared: 0,
      fixed: 1,
      newFailureElements: 2,
    });
    expect(c.pages.compared).toBe(2);
  });

  it('leaves pages only one scan covered out of the comparison', () => {
    const before = results([page(1), page(2)], [placed(2, [{ selector: '#old' }])]);
    const after = results([page(1), page(3)], [placed(3, [{ selector: '#new' }])]);
    const c = compare(before, after);
    expect(c.fixed).toEqual([]);
    expect(c.issues[0]).toMatchObject({ status: 'not-compared', newElements: 0 });
    expect(c.pages).toEqual({ compared: 1, onlyInBaseline: [url(2)], onlyInCurrent: [url(3)] });
    expect(c.counts.notCompared).toBe(1);
  });

  it('does not compare pages that could not be scanned', () => {
    const before = results([page(1, 'blocked')], [placed(1, [{ selector: '#x' }])]);
    const after = results([page(1)], [placed(1, [{ selector: '#x' }])]);
    expect(compare(before, after).issues[0]?.status).toBe('not-compared');
  });

  it('matches site-wide elements with the same elements on each page', () => {
    const before = results(
      [page(1), page(2)],
      [placed(1, [{ selector: 'header img' }]), placed(2, [{ selector: 'header img' }])],
    );
    const grouped = groupSiteWide(
      [
        placed(1, [{ selector: 'header img' }]),
        placed(2, [{ selector: 'header img' }]),
        placed(3, [{ selector: 'header img' }]),
      ],
      pageUrls,
    );
    const after = results([page(1), page(2), page(3)], grouped);
    const c = compare(before, after);
    expect(after.issues[0]?.pages).toEqual([1, 2, 3]);
    expect(c.issues[0]).toMatchObject({ status: 'existing', newElements: 0 });
    expect(c.fixed).toEqual([]);
    // And the other way round: a site-wide issue that disappears is fixed once.
    const back = compare(after, results([page(1), page(2), page(3)], []));
    expect(back.fixed).toHaveLength(1);
    expect(back.fixed[0]?.elements).toBe(3);
    expect(back.fixed[0]?.pageUrls).toEqual([url(1), url(2), url(3)]);
  });

  it('notes differences in settings and versions', () => {
    const c = compare(results([page(1)], [], '0.1.0'), results([page(1)], [], '0.2.0'));
    expect(c.notes).toEqual([
      'The scans were made with different versions of the scanner: 0.1.0 before, 0.2.0 now.',
    ]);
  });

  it('with a baseline, --fail-on counts only failures with new elements or not compared', () => {
    const issue = orderIssues([placed(1, [{ selector: '#a' }])])[0];
    if (!issue) throw new Error('no issue');
    expect(hasFailingIssue([issue], 'serious')).toBe(true);
    expect(
      hasFailingIssue([{ ...issue, baseline: { status: 'existing', newElements: 0 } }], 'serious'),
    ).toBe(false);
    expect(
      hasFailingIssue([{ ...issue, baseline: { status: 'existing', newElements: 1 } }], 'serious'),
    ).toBe(true);
    expect(
      hasFailingIssue(
        [{ ...issue, baseline: { status: 'not-compared', newElements: 0 } }],
        'serious',
      ),
    ).toBe(true);
  });
});

describe('asComparableResults', () => {
  it('accepts results of format 1 and refuses anything else', () => {
    const ok = results([page(1)], []);
    expect(asComparableResults(ok, 'a.json')).toBe(ok);
    expect(() => asComparableResults({ hello: 1 }, 'a.json')).toThrow(
      'a.json is not a results.json file written by the scanner.',
    );
    expect(() => asComparableResults({ ...ok, schemaVersion: '2.0.0' }, 'a.json')).toThrow(
      /format 2\.0\.0/,
    );
  });
});
