import { readDataFile } from './load.js';
import { criteriaInScope } from './wcag.js';
import type { WcagLevel, WcagVersion } from './wcag.js';

export interface AxeRuleMapping {
  id: string;
  /** WCAG success criteria the rule tests, possibly none (best practices). */
  criteria: string[];
  bestPractice: boolean;
  experimental: boolean;
  deprecated: boolean;
  override?: { reason: string; source: string };
}

export interface AxeRulesData {
  title: string;
  engine: 'axe-core';
  engineVersion: string;
  sources: string[];
  license: string;
  rules: AxeRuleMapping[];
}

let cache: AxeRulesData | undefined;

export function axeRulesData(): AxeRulesData {
  cache ??= readDataFile('axe-rules.json') as AxeRulesData;
  return cache;
}

export function axeRule(id: string): AxeRuleMapping | undefined {
  return axeRulesData().rules.find((r) => r.id === id);
}

export interface AxeRuleSelection {
  version: WcagVersion;
  level: WcagLevel;
  /** Also run best-practice rules, reported apart from WCAG results. */
  bestPractices: boolean;
}

/**
 * The axe-core rules to run: those testing at least one success criterion in
 * scope, plus best practices when asked. Experimental and deprecated rules
 * never run.
 */
export function selectAxeRules(selection: AxeRuleSelection): string[] {
  const inScope = new Set(criteriaInScope(selection.version, selection.level).map((c) => c.id));
  return axeRulesData()
    .rules.filter((r) => !r.experimental && !r.deprecated)
    .filter(
      (r) =>
        r.criteria.some((c) => inScope.has(c)) ||
        (selection.bestPractices && r.bestPractice && r.criteria.length === 0),
    )
    .map((r) => r.id);
}
