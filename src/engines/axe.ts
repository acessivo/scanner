import { createRequire } from 'node:module';

import { AxeBuilder } from '@axe-core/playwright';
import type { NodeResult, Result } from 'axe-core';
import type { Page } from 'playwright';

import { axeRule } from '../data/axe-rules.js';
import { issueFingerprint, nodeFingerprint } from '../model/fingerprint.js';
import { redactHtml } from '../model/redact.js';
import { IMPACTS } from '../model/types.js';
import type { MergedIssue, StateIssue } from '../model/merge.js';
import type { Impact, Issue, Outcome } from '../model/types.js';

export const AXE_ENGINE = 'axe-core';

/** The version of axe-core that runs in the page. */
export function axeVersion(): string {
  const require = createRequire(import.meta.url);
  return (require('axe-core/package.json') as { version: string }).version;
}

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
    helpUrl: result.helpUrl.replace(/\?application=.*$/, ''),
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

export interface AxePageResult {
  issues: PageIssue[];
  /** Rules that found something to test on the page (not inapplicable). */
  applied: string[];
}

/** Runs the given axe-core rules on a loaded page. */
/**
 * Part of a page for axe-core: a selector, or a path of selectors through
 * iframes (the iframe first).
 */
export type AxeTarget = string | string[];

export async function runAxe(
  page: Page,
  rules: string[],
  context: { include?: AxeTarget; exclude?: AxeTarget[] } = {},
): Promise<AxePageResult> {
  // Options are set in one call: AxeBuilder.options() replaces what
  // withRules() would set, so runOnly goes here.
  const builder = new AxeBuilder({ page });
  if (context.include) builder.include(context.include);
  for (const target of context.exclude ?? []) builder.exclude(target);
  const results = await builder
    .options({
      runOnly: { type: 'rule', values: rules },
      xpath: true,
      resultTypes: ['violations', 'incomplete'],
    })
    .analyze();
  const inapplicable = new Set(results.inapplicable.map((r) => r.id));
  return {
    issues: [
      ...results.violations.map((r) => toPageIssue(r, 'fail')),
      ...results.incomplete.map((r) => toPageIssue(r, 'needs-review')),
    ].filter((i) => i.nodes.length > 0),
    applied: rules.filter((r) => !inapplicable.has(r)),
  };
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
