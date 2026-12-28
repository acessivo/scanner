import { clauseFor, standardCriteria } from '../data/standards.js';
import type { Standard } from '../data/standards.js';
import { criterionName } from '../data/wcag.js';
import type {
  CriterionResult,
  CriterionStatus,
  Issue,
  StandardCriterion,
  StandardResult,
} from './types.js';

/**
 * The results for each standard: its criteria with the status the scan gave
 * them. Criteria the scan did not report on are "not-tested", apart from
 * 4.1.1 Parsing, which the W3C errata treat as always satisfied for HTML
 * (it is not in WCAG 2.2, so a 2.2 scan has no result for it).
 */
export function standardsResults(
  standards: readonly Standard[],
  criteria: readonly CriterionResult[],
  issues: readonly Issue[],
): StandardResult[] {
  const byId = new Map(criteria.map((c) => [c.id, c]));
  return standards.map((s) => {
    const list: StandardCriterion[] = standardCriteria(s).map((c) => {
      const result = byId.get(c.id);
      let status: CriterionStatus;
      let failures = 0;
      let needsReview = 0;
      if (c.id === '4.1.1') status = 'satisfied-by-errata';
      else if (result) {
        ({ status, failures, needsReview } = result);
      } else {
        const wcag = issues.filter((i) => !i.bestPractice && i.criteria.includes(c.id));
        failures = wcag.filter((i) => i.outcome === 'fail').length;
        needsReview = wcag.filter((i) => i.outcome === 'needs-review').length;
        status = failures > 0 ? 'fail' : needsReview > 0 ? 'needs-review' : 'not-tested';
      }
      const clause = clauseFor(s, c.id);
      return {
        id: c.id,
        ...(clause ? { clause } : {}),
        name: criterionName(c, s.wcag.version),
        level: c.level,
        status,
        failures,
        needsReview,
      };
    });
    const counts: Record<CriterionStatus, number> = {
      fail: 0,
      'needs-review': 0,
      'no-failures-found': 0,
      'not-tested': 0,
      'satisfied-by-errata': 0,
    };
    for (const c of list) counts[c.status] += 1;
    return {
      id: s.id,
      name: s.name,
      shortName: s.shortName,
      kind: s.kind,
      jurisdiction: s.jurisdiction,
      status: s.status,
      lastReviewed: s.lastReviewed,
      sources: s.sources,
      scope: s.scope,
      dates: s.dates,
      wcag: s.wcag,
      criteria: list,
      counts,
      requirements: s.requirements,
    };
  });
}
