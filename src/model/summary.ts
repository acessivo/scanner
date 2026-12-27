import { compareCriteria, criteriaInScope, criterionName } from '../data/wcag.js';
import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import type {
  CriterionResult,
  CriterionStatus,
  ImpactCounts,
  Issue,
  PageResult,
  Summary,
} from './types.js';

const ERRATA_NOTE =
  'Removed in WCAG 2.2. For WCAG 2.0 and 2.1, the W3C errata say this criterion is always ' +
  'satisfied for content in HTML or XML, so it is not tested.';

/**
 * The status of every success criterion in scope, from the issues found and
 * the criteria each rule run tests.
 */
export function criteriaResults(
  version: WcagVersion,
  level: WcagLevel,
  issues: Issue[],
  rulesByCriterion: Map<string, string[]>,
): CriterionResult[] {
  return criteriaInScope(version, level).map((c) => {
    const wcagIssues = issues.filter((i) => !i.bestPractice && i.criteria.includes(c.id));
    const failures = wcagIssues.filter((i) => i.outcome === 'fail').length;
    const needsReview = wcagIssues.filter((i) => i.outcome === 'needs-review').length;
    const rules = [...(rulesByCriterion.get(c.id) ?? [])].sort();
    let status: CriterionStatus;
    if (c.id === '4.1.1') status = 'satisfied-by-errata';
    else if (failures > 0) status = 'fail';
    else if (needsReview > 0) status = 'needs-review';
    else if (rules.length > 0) status = 'no-failures-found';
    else status = 'not-tested';
    return {
      id: c.id,
      name: criterionName(c, version),
      level: c.level,
      status,
      failures,
      needsReview,
      rules,
      understanding: c.understanding,
      ...(c.id === '4.1.1' ? { note: ERRATA_NOTE } : {}),
    };
  });
}

function impactCounts(issues: Issue[]): ImpactCounts {
  const counts: ImpactCounts = { critical: 0, serious: 0, moderate: 0, minor: 0, unknown: 0 };
  for (const i of issues) counts[i.impact ?? 'unknown'] += 1;
  return counts;
}

const elements = (issues: Issue[]): number => issues.reduce((n, i) => n + i.nodes.length, 0);

export function summarize(
  pages: PageResult[],
  issues: Issue[],
  criteria: CriterionResult[],
): Summary {
  const wcag = issues.filter((i) => !i.bestPractice);
  const fails = wcag.filter((i) => i.outcome === 'fail');
  const review = wcag.filter((i) => i.outcome === 'needs-review');
  const bp = issues.filter((i) => i.bestPractice);
  const byStatus: Record<CriterionStatus, number> = {
    fail: 0,
    'needs-review': 0,
    'no-failures-found': 0,
    'not-tested': 0,
    'satisfied-by-errata': 0,
  };
  for (const c of criteria) byStatus[c.status] += 1;
  return {
    pagesRequested: pages.length,
    pagesScanned: pages.filter((p) => p.status === 'scanned').length,
    pagesFailed: pages.filter((p) => p.status === 'failed').length,
    pagesBlocked: pages.filter((p) => p.status === 'blocked').length,
    pagesGated: pages.filter((p) => p.status === 'gated').length,
    pagesCovered: pages.filter(
      (p) => p.status === 'scanned' && p.states.some((s) => s.covered !== undefined),
    ).length,
    statesFailed: pages
      .filter((p) => p.status === 'scanned')
      .reduce((n, p) => n + p.states.filter((s) => s.status !== 'scanned').length, 0),
    failures: { ...impactCounts(fails), total: fails.length, elements: elements(fails) },
    needsReview: { total: review.length, elements: elements(review) },
    bestPractices: { total: bp.length, elements: elements(bp) },
    criteria: byStatus,
  };
}

/**
 * Orders issues: WCAG before best practices, site-wide before page issues,
 * then by first criterion, page and rule; numbers them from 1.
 */
export function orderIssues(issues: Omit<Issue, 'id'>[]): Issue[] {
  const key = (i: Omit<Issue, 'id'>): string => i.criteria[0] ?? '9.9.9';
  return [...issues]
    .sort(
      (a, b) =>
        Number(a.bestPractice) - Number(b.bestPractice) ||
        Number(b.pages !== undefined) - Number(a.pages !== undefined) ||
        compareCriteria(key(a), key(b)) ||
        a.page - b.page ||
        a.ruleId.localeCompare(b.ruleId) ||
        a.outcome.localeCompare(b.outcome),
    )
    .map((issue, index) => ({ id: index + 1, ...issue }));
}
