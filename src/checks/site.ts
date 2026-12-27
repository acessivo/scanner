// Site checks (SCANNER.md section 6): compare what pages share. Duplicate
// page titles (2.4.2), navigation in a different order (3.2.3), and the
// same link named differently on different pages (3.2.4). Pure functions
// over the facts each page's desktop state gathered.

import type { PageIssue } from '../engines/axe.js';
import type { NavFact, PageFacts } from './content.js';
import { ownIssue, ownRule } from './rules.js';

export const SITE_RULES = [
  'page-title-duplicate',
  'consistent-navigation',
  'consistent-identification',
] as const;

export interface SitePage {
  number: number;
  facts: PageFacts;
}

export interface SiteResult {
  /** Issues by page number. */
  issues: Map<number, PageIssue[]>;
  applied: string[];
}

const MAX_NODES = 10;

/** The most frequent value, the first seen on a tie. */
function mostCommon<T>(values: T[], key: (v: T) => string): T | undefined {
  const counts = new Map<string, { value: T; n: number }>();
  for (const v of values) {
    const k = key(v);
    const c = counts.get(k);
    if (c) c.n += 1;
    else counts.set(k, { value: v, n: 1 });
  }
  let best: { value: T; n: number } | undefined;
  for (const c of counts.values()) if (!best || c.n > best.n) best = c;
  return best?.value;
}

/** Which navigation of another page is the same navigation: same name, else same position, sharing links. */
function sameNav(a: NavFact, others: NavFact[]): NavFact | undefined {
  const shares = (b: NavFact): boolean => {
    const paths = new Set(a.links.map((l) => l.path));
    const common = b.links.filter((l) => paths.has(l.path)).length;
    return common >= 2 && common >= Math.min(a.links.length, b.links.length) / 2;
  };
  if (a.name !== '') return others.find((b) => b.name === a.name && shares(b));
  return others.find((b) => b.name === '' && b.index === a.index && shares(b));
}

/** Compares the pages' facts and returns site-level issues, placed on the pages they concern. */
export function siteChecks(pages: SitePage[], inScope: (c: string) => boolean): SiteResult {
  const issues = new Map<number, PageIssue[]>();
  const applied: string[] = [];
  const runs = (id: string): boolean => ownRule(id)?.criteria.some(inScope) ?? false;
  const add = (
    page: number,
    id: string,
    nodes: { selector: string; html: string; summary: string }[],
  ): void => {
    if (nodes.length === 0) return;
    const i = ownIssue(id, 'needs-review', nodes.slice(0, MAX_NODES));
    issues.set(page, [...(issues.get(page) ?? []), { ...i, criteria: i.criteria.filter(inScope) }]);
  };
  if (pages.length < 2) return { issues, applied };

  if (runs('page-title-duplicate')) {
    applied.push('page-title-duplicate');
    const byTitle = new Map<string, SitePage[]>();
    for (const p of pages) {
      const t = p.facts.title.trim().replace(/\s+/g, ' ');
      if (t === '') continue;
      byTitle.set(t.toLowerCase(), [...(byTitle.get(t.toLowerCase()) ?? []), p]);
    }
    for (const group of byTitle.values()) {
      // Pages that ended at the same address are one page.
      const distinct = new Set(group.map((p) => p.facts.path));
      if (distinct.size < 2) continue;
      for (const p of group) {
        add(p.number, 'page-title-duplicate', [
          {
            selector: 'title',
            html: p.facts.titleHtml,
            summary: `${String(distinct.size)} pages of the sample have the title "${p.facts.title.trim()}", so it does not tell them apart.`,
          },
        ]);
      }
    }
  }

  if (runs('consistent-navigation')) {
    applied.push('consistent-navigation');
    // Each navigation is compared with the same navigation on the first page of the sample that has it.
    for (const [index, p] of pages.entries()) {
      const nodes = [];
      for (const nav of p.facts.navs) {
        let ref: NavFact | undefined;
        let refPage: SitePage | undefined;
        for (const earlier of pages.slice(0, index)) {
          ref = sameNav(nav, earlier.facts.navs);
          if (ref) {
            refPage = earlier;
            break;
          }
        }
        if (!ref || !refPage) continue;
        const here = new Set(nav.links.map((l) => l.path));
        const there = new Set(ref.links.map((l) => l.path));
        const order = (links: NavFact['links'], keep: Set<string>): string[] => [
          ...new Set(links.map((l) => l.path).filter((x) => keep.has(x))),
        ];
        const a = order(nav.links, there);
        const b = order(ref.links, here);
        if (a.join('\n') === b.join('\n')) continue;
        nodes.push({
          selector: nav.selector,
          html: nav.html,
          summary: `This navigation${nav.name ? ` ("${nav.name}")` : ''} lists the links it shares with page ${String(refPage.number)} in another order. There: ${b.slice(0, 8).join(', ')}. Here: ${a.slice(0, 8).join(', ')}.`,
        });
      }
      add(p.number, 'consistent-navigation', nodes);
    }
  }

  if (runs('consistent-identification')) {
    applied.push('consistent-identification');
    // Links in the header, navigation and footer, by target, with the names each page gives them.
    const byTarget = new Map<
      string,
      { page: number; name: string; selector: string; html: string }[]
    >();
    for (const p of pages) {
      const seen = new Set<string>();
      for (const c of p.facts.controls) {
        if (c.target.startsWith('button:') || seen.has(c.target)) continue;
        seen.add(c.target);
        byTarget.set(c.target, [
          ...(byTarget.get(c.target) ?? []),
          { page: p.number, name: c.name, selector: c.selector, html: c.html },
        ]);
      }
    }
    const perPage = new Map<number, { selector: string; html: string; summary: string }[]>();
    for (const [target, uses] of byTarget) {
      if (new Set(uses.map((u) => u.page)).size < 2) continue;
      const usual = mostCommon(uses, (u) => u.name);
      if (!usual) continue;
      const usualCount = uses.filter((u) => u.name === usual.name).length;
      if (usualCount < 2) continue;
      for (const u of uses) {
        if (u.name === usual.name) continue;
        perPage.set(u.page, [
          ...(perPage.get(u.page) ?? []),
          {
            selector: u.selector,
            html: u.html,
            summary: `This link to ${target} is named "${u.name}" here, but "${usual.name}" on ${String(usualCount)} other pages of the sample.`,
          },
        ]);
      }
    }
    for (const [page, nodes] of perPage) add(page, 'consistent-identification', nodes);
  }
  return { issues, applied };
}
