import type { NodeResult, Result } from 'axe-core';

import { axeRule } from '../data/axe-rules.js';
import { issueFingerprint, nodeFingerprint } from '../model/fingerprint.js';
import { redactHtml } from '../model/redact.js';
import { IMPACTS } from '../model/types.js';
import type { MergedIssue, StateIssue } from '../model/merge.js';
import type { Impact, Issue, Outcome } from '../model/types.js';

/**
 * Turns axe-core results into the scanner's results model. No Node.js or
 * Playwright imports, so it runs in browsers too (see src/core.ts).
 */

export const AXE_ENGINE = 'axe-core';

/** An issue found in one state, before it is placed in the scan. */
export type PageIssue = StateIssue;

/**
 * axe-core targets are a path through iframes, and each step may be a path
 * through shadow roots. Joined with " >>> " for display.
 */
export function selectorFromTarget(target: NodeResult['target']): string {
  return target.map((step) => (Array.isArray(step) ? step.join(' >>> ') : step)).join(' >>> ');
}

function toImpact(value: string | null | undefined): Impact | null {
  return IMPACTS.find((i) => i === value) ?? null;
}

function nodeSummary(node: NodeResult): string {
  if (node.failureSummary) return node.failureSummary.trim();
  return [...node.any, ...node.all, ...node.none]
    .map((c) => c.message)
    .filter(Boolean)
    .join('\n');
}

/** The documentation link without the "?application=" query axe-core adds. */
function withoutTrackingQuery(url: string): string {
  const query = url.indexOf('?application=');
  return query === -1 ? url : url.slice(0, query);
}

export function toPageIssue(result: Result, outcome: Outcome): PageIssue {
  const mapping = axeRule(result.id);
  return {
    engine: AXE_ENGINE,
    ruleId: result.id,
    outcome,
    impact: toImpact(result.impact),
    criteria: mapping?.criteria ?? [],
    bestPractice: mapping?.bestPractice ?? result.tags.includes('best-practice'),
    description: result.description,
    help: result.help,
    // The documentation link without the tracking query axe-core adds.
    helpUrl: withoutTrackingQuery(result.helpUrl),
    nodes: result.nodes.map((node) => {
      const xpath = node.xpath ? selectorFromTarget(node.xpath) : undefined;
      return {
        selector: selectorFromTarget(node.target),
        ...(xpath ? { xpath } : {}),
        html: redactHtml(node.html),
        summary: nodeSummary(node),
      };
    }),
  };
}

/**
 * The issues in one axe-core run, from its violations (failures) and
 * incomplete results (to review by a person). Issues whose elements were all
 * left out are dropped.
 */
export function toPageIssues(results: { violations: Result[]; incomplete: Result[] }): PageIssue[] {
  return [
    ...results.violations.map((r) => toPageIssue(r, 'fail')),
    ...results.incomplete.map((r) => toPageIssue(r, 'needs-review')),
  ].filter((i) => i.nodes.length > 0);
}

/** Adds the page and fingerprints to the issues found on one page. */
export function placeIssues(
  issues: MergedIssue[],
  page: number,
  pageUrl: string,
): Omit<Issue, 'id'>[] {
  return issues.map((issue) => {
    const fingerprint = issueFingerprint(
      issue.engine,
      issue.ruleId,
      issue.outcome,
      issue.criteria,
      pageUrl,
      issue.component,
    );
    return {
      ...issue,
      page,
      pageUrl,
      fingerprint,
      nodes: issue.nodes.map((n) => ({
        ...n,
        fingerprint: nodeFingerprint(fingerprint, n.selector),
      })),
    };
  });
}
