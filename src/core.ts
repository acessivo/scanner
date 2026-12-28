/**
 * The browser-safe part of the scanner: data, results model, axe-core result
 * normalization and report writers, with no Node.js or Playwright imports.
 * Published as "@acessivo/scanner/core" for tools that run in a browser,
 * such as the Acessivo Audit extension. A test bundles it for the browser to
 * keep it that way (test/core.test.ts).
 *
 * In a browser there is no file system, so give it the data files first:
 *
 *   import wcag from '@acessivo/scanner/data/wcag.json';
 *   import axeRules from '@acessivo/scanner/data/axe-rules.json';
 *   provideData({ 'wcag.json': wcag, 'axe-rules.json': axeRules });
 *
 * Add 'standards.json' and 'profiles.json' the same way to use the
 * standards and profiles.
 */

export { provideData } from './data/load.js';
export {
  WCAG_VERSIONS,
  WCAG_LEVELS,
  wcagData,
  criterion,
  criterionName,
  criteriaInScope,
  compareCriteria,
  inVersion,
  isWcagVersion,
  isWcagLevel,
} from './data/wcag.js';
export type { Criterion, Guideline, WcagData, WcagLevel, WcagVersion } from './data/wcag.js';
export { axeRule, axeRulesData, selectAxeRules } from './data/axe-rules.js';
export type { AxeRuleMapping, AxeRuleSelection, AxeRulesData } from './data/axe-rules.js';
export { standardsData, standard, standardCriteria, clauseFor } from './data/standards.js';
export { DEFAULT_PROFILE, profilesData, profile, selectProfiles } from './data/profiles.js';
export type { Profile, ProfileSelection, ProfilesData } from './data/profiles.js';
export type {
  Jurisdiction,
  Requirement,
  Source,
  Standard,
  StandardDate,
  StandardsData,
  StandardWcag,
  WcagRole,
} from './data/standards.js';

export {
  RESULTS_SCHEMA_VERSION,
  IMPACTS,
  STATE_NAMES,
  IN_BROWSER_STATE,
  isStateName,
  isInBrowserState,
} from './model/types.js';
export type * from './model/types.js';
export { DISCLAIMER } from './model/disclaimer.js';
export {
  issueFingerprint,
  nodeFingerprint,
  normalizeSelector,
  urlPath,
} from './model/fingerprint.js';
export { redactHtml } from './model/redact.js';
export { mergeStates } from './model/merge.js';
export { INVENTORY_MAX, toInventory } from './model/inventory.js';
export type { RawInventory } from './model/inventory.js';
export { groupSiteWide } from './model/group.js';
export { compare, withComparison, asComparableResults } from './model/compare.js';
export type { ComparableResults } from './model/compare.js';
export type { MergedIssue, StateIssue } from './model/merge.js';
export { criteriaResults, summarize, orderIssues } from './model/summary.js';
export { standardsResults } from './model/standards.js';

export {
  AXE_ENGINE,
  placeIssues,
  selectorFromTarget,
  toPageIssue,
  toPageIssues,
} from './engines/axe-results.js';
export type { PageIssue } from './engines/axe-results.js';

export { REPORT_FORMATS, REPORT_FILES, renderJson, renderReports } from './reports/render.js';
export { renderManual, pageSlug } from './reports/manual.js';
export type { ManualFile } from './reports/manual.js';
export { manualData, manualCheck } from './data/manual.js';
export type { ManualCheck, ManualData, ManualInventory, ManualMethod } from './data/manual.js';
export type { RenderedReport, ReportFormat } from './reports/render.js';
export { renderHtml } from './reports/html.js';
export { renderMarkdown } from './reports/markdown.js';
export { renderCsv } from './reports/csv.js';
export { renderSarif, sarifLog } from './reports/sarif.js';
