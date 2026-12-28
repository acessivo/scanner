import { isStatementLink } from '../checks/statement.js';
import type { PageResult, StandardResult, StatementResult } from './types.js';

const DAY = 24 * 60 * 60 * 1000;

function withoutHash(href: string): string {
  const i = href.indexOf('#');
  return i === -1 ? href : href.slice(0, i);
}

/** Missing items worth saying, with what the model statements ask for. */
const MISSING: [keyof NonNullable<StatementResult['facts']>['items'], string][] = [
  [
    'compliance',
    'No compliance status was found: the statement should say whether the site is fully, partially or not compliant.',
  ],
  [
    'standard',
    'No standard was named: the statement should name the standard used, such as WCAG 2.2 AA or EN 301 549.',
  ],
  ['nonAccessible', 'No section on content that is not accessible was found.'],
  ['prepared', 'No date of preparation was found.'],
  [
    'method',
    'No assessment method was found: the EU model statement asks whether it was a self-assessment or by a third party.',
  ],
  [
    'feedback',
    'No feedback or contact wording was found: the statement should say how to report accessibility problems.',
  ],
  ['enforcement', 'No enforcement procedure was found.'],
];

/**
 * Where the accessibility statement is and what it contains, from the
 * pages scanned: their link lists and the statement pages they include.
 */
export function statementResult(
  pages: readonly PageResult[],
  standards: readonly StandardResult[],
  scannedAt: string,
): StatementResult {
  const required = standards.some((s) =>
    s.requirements.some((r) => r.automated === 'accessibility-statement'),
  );
  const scanned = pages.filter((p) => p.status === 'scanned');
  const desktop = (p: PageResult) => p.states.find((s) => s.state === 'desktop');
  const statementPages = scanned.filter((p) => desktop(p)?.statement !== undefined);
  const byHref = new Map<string, { href: string; name: string; pages: number[] }>();
  const linking = new Set<number>();
  for (const p of scanned) {
    for (const l of desktop(p)?.inventory?.links ?? []) {
      if (!isStatementLink(l.name, l.href)) continue;
      const href = withoutHash(l.href);
      const entry = byHref.get(href) ?? { href, name: l.name, pages: [] };
      if (!entry.pages.includes(p.number)) entry.pages.push(p.number);
      byHref.set(href, entry);
      linking.add(p.number);
    }
  }
  const isRoot = (url: string): boolean => {
    try {
      return /^\/(index\.\w+)?$/.test(new URL(url).pathname);
    } catch {
      return false;
    }
  };
  const home =
    scanned.find((p) => p.reasons.includes('home page')) ?? scanned.find((p) => isRoot(p.url));
  const linkedFromHome = home ? linking.has(home.number) : null;
  const statementNumbers = new Set(statementPages.map((p) => p.number));
  const pagesWithoutLink = scanned
    .filter((p) => !statementNumbers.has(p.number) && !linking.has(p.number))
    .map((p) => p.number);
  const first = statementPages[0];
  const facts = first ? desktop(first)?.statement : undefined;
  const result: StatementResult = {
    required,
    pages: statementPages.map((p) => p.number),
    links: [...byHref.values()],
    linkedFromHome,
    pagesWithoutLink,
    notes: [],
  };
  const notes = result.notes;
  if (!first && byHref.size === 0) {
    notes.push(
      `No accessibility statement was found: no page in the sample looks like one, and no scanned page links to one.${required ? ' The standards chosen ask for one.' : ''}`,
    );
    return result;
  }
  if (!first) {
    notes.push(
      `A link to an accessibility statement was found (${[...byHref.keys()].join(', ')}), but the page is not in the sample, so its contents were not checked. Scan it too, for example as a start page.`,
    );
  }
  if (linkedFromHome === false) {
    notes.push(
      'The home page has no link to the accessibility statement. The model statements ask for a link from the home page or from every page, for example in the footer.',
    );
  }
  if (!first || !facts) return result;
  result.page = first.number;
  result.facts = facts;
  const date = facts.reviewed ?? facts.prepared;
  if (date) {
    const age = Math.floor((Date.parse(scannedAt) - Date.parse(date)) / DAY);
    if (Number.isFinite(age) && age >= 0) result.ageDays = age;
    if (age > 365) {
      notes.push(
        `The statement was last ${facts.reviewed ? 'reviewed' : 'prepared'} on ${date}, more than a year before the scan. The GOV.UK sample statement asks for a review at least once a year, and the EU model statement recommends it.`,
      );
    }
  }
  if (required) {
    for (const [item, text] of MISSING) if (!facts.items[item]) notes.push(text);
    if (facts.contacts === 0) {
      notes.push('No email address, phone number or contact link was found on the statement page.');
    }
    if (
      facts.wcagVersion &&
      facts.wcagVersion < '2.2' &&
      standards.some((s) => s.id === 'uk-psbar')
    ) {
      notes.push(
        `The statement names WCAG ${facts.wcagVersion}; GOV.UK guidance asks UK public sector bodies to meet WCAG 2.2 AA.`,
      );
    }
  }
  return result;
}
