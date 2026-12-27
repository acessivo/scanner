import { createRequire } from 'node:module';

import { AxeBuilder } from '@axe-core/playwright';
import type { Page } from 'playwright';

import { toPageIssues } from './axe-results.js';
import type { PageIssue } from './axe-results.js';

export {
  AXE_ENGINE,
  placeIssues,
  selectorFromTarget,
  toPageIssue,
  toPageIssues,
} from './axe-results.js';
export type { PageIssue } from './axe-results.js';

/** The version of axe-core that runs in the page. */
export function axeVersion(): string {
  const require = createRequire(import.meta.url);
  return (require('axe-core/package.json') as { version: string }).version;
}

export interface AxePageResult {
  issues: PageIssue[];
  /** Rules that found something to test on the page (not inapplicable). */
  applied: string[];
}

/**
 * Part of a page for axe-core: a selector, or a path of selectors through
 * iframes (the iframe first).
 */
export type AxeTarget = string | string[];

/** Runs the given axe-core rules on a loaded page. */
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
    issues: toPageIssues(results),
    applied: rules.filter((r) => !inapplicable.has(r)),
  };
}
