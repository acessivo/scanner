import { normalizeSelector, urlPath } from './fingerprint.js';
import type {
  Comparison,
  FixedIssue,
  Issue,
  IssueBaseline,
  PageResult,
  ScanResults,
} from './types.js';

/** The parts of a results file that comparing needs, so older drafts can be read. */
export type ComparableResults = Pick<
  ScanResults,
  'schemaVersion' | 'tool' | 'startedAt' | 'pages' | 'issues'
> &
  Partial<Pick<ScanResults, 'settings' | 'engines'>>;

function kindKey(i: Issue): string {
  return [i.engine, i.ruleId, i.outcome, [...i.criteria].sort().join(','), i.component ?? ''].join(
    '\u0000',
  );
}

/** Pages scanned in at least one state, by address path and query. */
function scannedPaths(pages: PageResult[]): Map<number, string> {
  const out = new Map<number, string>();
  for (const p of pages) if (p.status === 'scanned') out.set(p.number, urlPath(p.url));
  return out;
}

/**
 * Every place an issue reports an element: one key per element and page,
 * from its kind (engine, rule, outcome, criteria, component), the element's
 * normalized selector and the page path. A site-wide element counts once on
 * each of its pages, so an issue that becomes site-wide in a larger sample
 * still matches its page issues in the baseline.
 */
function occurrences(issue: Issue, paths: Map<number, string>): { key: string; path: string }[] {
  const kind = kindKey(issue);
  return issue.nodes.flatMap((node) =>
    (node.pages ?? issue.pages ?? [issue.page]).flatMap((page) => {
      const path = paths.get(page);
      return path === undefined
        ? []
        : [{ key: [kind, normalizeSelector(node.selector), path].join('\u0001'), path }];
    }),
  );
}

function settingsNotes(a: ComparableResults, b: ComparableResults): string[] {
  const notes: string[] = [];
  const sa = a.settings;
  const sb = b.settings;
  if (sa && sb) {
    if (sa.wcagVersion !== sb.wcagVersion || sa.level !== sb.level) {
      notes.push(
        `The scans used different scopes: WCAG ${sa.wcagVersion} level ${sa.level} before, WCAG ${sb.wcagVersion} level ${sb.level} now.`,
      );
    }
    const states = (s: typeof sa): string => s.states.map((x) => x.name).join(', ');
    if (states(sa) !== states(sb)) {
      notes.push(`The scans used different states: ${states(sa)} before, ${states(sb)} now.`);
    }
    const engines = (s: typeof sa): string => s.engines.join(', ');
    if (engines(sa) !== engines(sb)) {
      notes.push(`The scans used different engines: ${engines(sa)} before, ${engines(sb)} now.`);
    }
    if (sa.bestPractices !== sb.bestPractices) {
      notes.push('Only one of the scans ran the best-practice rules.');
    }
  }
  const versions = (r: ComparableResults): string =>
    (r.engines ?? []).map((e) => `${e.name} ${e.version}`).join(', ');
  if (a.engines && b.engines && versions(a) !== versions(b)) {
    notes.push(
      `The engine versions differ (${versions(a)} before, ${versions(b)} now), so some changes may come from rule changes rather than from the site.`,
    );
  }
  if (a.tool.version !== b.tool.version) {
    notes.push(
      `The scans were made with different versions of the scanner: ${a.tool.version} before, ${b.tool.version} now.`,
    );
  }
  return notes;
}

/**
 * Compares a scan with an earlier scan of the same site (the baseline).
 * Elements are matched by issue kind, normalized selector and page path, and
 * only on pages both scans covered: an issue on a page the other scan did
 * not reach is neither new nor fixed.
 */
export function compare(baseline: ComparableResults, current: ComparableResults): Comparison {
  const oldPaths = scannedPaths(baseline.pages);
  const newPaths = scannedPaths(current.pages);
  const oldSet = new Set(oldPaths.values());
  const newSet = new Set(newPaths.values());
  const both = new Set([...oldSet].filter((p) => newSet.has(p)));
  const inBoth = (paths: Map<number, string>): Map<number, string> =>
    new Map([...paths].filter(([, p]) => both.has(p)));
  const oldCompared = inBoth(oldPaths);
  const newCompared = inBoth(newPaths);

  const oldKeys = new Set(
    baseline.issues.flatMap((i) => occurrences(i, oldCompared)).map((o) => o.key),
  );
  const newKeys = new Set(
    current.issues.flatMap((i) => occurrences(i, newCompared)).map((o) => o.key),
  );

  const issues = current.issues.map((issue): { id: number } & IssueBaseline => {
    const occ = occurrences(issue, newCompared);
    if (occ.length === 0) return { id: issue.id, status: 'not-compared', newElements: 0 };
    const fresh = occ.filter((o) => !oldKeys.has(o.key)).length;
    return { id: issue.id, status: fresh === occ.length ? 'new' : 'existing', newElements: fresh };
  });

  const fixed: FixedIssue[] = [];
  for (const issue of baseline.issues) {
    const occ = occurrences(issue, oldCompared);
    if (occ.length === 0 || occ.some((o) => newKeys.has(o.key))) continue;
    const pageNumbers = issue.pages ?? [issue.page];
    fixed.push({
      fingerprint: issue.fingerprint,
      engine: issue.engine,
      ruleId: issue.ruleId,
      outcome: issue.outcome,
      impact: issue.impact,
      criteria: issue.criteria,
      bestPractice: issue.bestPractice,
      ...(issue.component ? { component: issue.component } : {}),
      help: issue.help,
      helpUrl: issue.helpUrl,
      pageUrls: pageNumbers
        .map((n) => baseline.pages.find((p) => p.number === n)?.url)
        .filter((u): u is string => u !== undefined),
      elements: occ.length,
    });
  }

  const wcag = new Set(current.issues.filter((i) => !i.bestPractice).map((i) => i.id));
  const failures = new Set(
    current.issues.filter((i) => !i.bestPractice && i.outcome === 'fail').map((i) => i.id),
  );
  const count = (status: IssueBaseline['status']): number =>
    issues.filter((i) => wcag.has(i.id) && i.status === status).length;
  const addresses = (paths: Map<number, string>, pages: PageResult[]): string[] =>
    [...paths]
      .filter(([, p]) => !both.has(p))
      .map(([n]) => pages.find((p) => p.number === n)?.url ?? '')
      .filter(Boolean);

  const info = (r: ComparableResults): Comparison['baseline'] => ({
    startedAt: r.startedAt,
    toolVersion: r.tool.version,
    schemaVersion: r.schemaVersion,
  });
  return {
    baseline: info(baseline),
    current: info(current),
    notes: settingsNotes(baseline, current),
    pages: {
      compared: both.size,
      onlyInBaseline: addresses(oldPaths, baseline.pages),
      onlyInCurrent: addresses(newPaths, current.pages),
    },
    counts: {
      new: count('new'),
      existing: count('existing'),
      notCompared: count('not-compared'),
      fixed: fixed.filter((f) => !f.bestPractice).length,
      newFailureElements: issues
        .filter((i) => failures.has(i.id))
        .reduce((n, i) => n + i.newElements, 0),
    },
    issues,
    fixed,
  };
}

/** Adds a comparison to scan results: the comparison itself and each issue's status. */
export function withComparison<T extends ScanResults>(results: T, comparison: Comparison): T {
  const byId = new Map(comparison.issues.map((i) => [i.id, i]));
  return {
    ...results,
    issues: results.issues.map((issue) => {
      const b = byId.get(issue.id);
      return b ? { ...issue, baseline: { status: b.status, newElements: b.newElements } } : issue;
    }),
    comparison,
  };
}

/**
 * Checks that a parsed file looks like scanner results that can be
 * compared, and returns it typed. Throws an Error with a plain message
 * otherwise.
 */
export function asComparableResults(data: unknown, label: string): ComparableResults {
  const r = data as Partial<ComparableResults> | null;
  if (
    typeof r !== 'object' ||
    r === null ||
    typeof r.schemaVersion !== 'string' ||
    !Array.isArray(r.pages) ||
    !Array.isArray(r.issues) ||
    typeof r.startedAt !== 'string' ||
    typeof r.tool?.version !== 'string'
  ) {
    throw new Error(`${label} is not a results.json file written by the scanner.`);
  }
  if (!r.schemaVersion.startsWith('1.')) {
    throw new Error(
      `${label} uses results format ${r.schemaVersion}, which this version cannot read; it reads format 1.`,
    );
  }
  return r as ComparableResults;
}
