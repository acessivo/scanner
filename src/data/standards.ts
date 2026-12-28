import { readDataFile } from './load.js';
import { criteriaInScope, type Criterion, type WcagLevel, type WcagVersion } from './wcag.js';

export type Jurisdiction = 'EU' | 'UK' | 'US';

/**
 * How a standard or law uses WCAG:
 * - conformance: it requires the WCAG version and level, directly or by
 *   repeating its criteria as clauses;
 * - presumption: meeting another standard (`standard`) is presumed to meet it;
 * - practical-target: it sets no technical standard, and the WCAG version
 *   and level are only what is used in practice. Never reported as a
 *   conformance target.
 */
export type WcagRole = 'conformance' | 'presumption' | 'practical-target';

export interface Source {
  title: string;
  url: string;
}

export interface StandardDate {
  /** A date (2025-06-28) or a month (2021-03). */
  date: string;
  event: string;
}

export interface StandardWcag {
  version: WcagVersion;
  level: WcagLevel;
  role: WcagRole;
  /**
   * The standard whose conformance gives the presumption, for role
   * presumption; for role practical-target, the standard used as the
   * practical reference.
   */
  standard?: string;
  /**
   * Criteria of the version and level that the standard leaves out, for
   * example 1.2.4 Captions (live) for the Web Accessibility Directive.
   */
  excludedCriteria?: string[];
  /** How a criterion number becomes a clause number, for example "9.{criterion}". */
  clauseFormat?: string;
  /** The provision that brings WCAG in, for example "E205.4". */
  reference?: string;
  /** A later WCAG version and level shown as recommended. */
  recommended?: { version: WcagVersion; level: WcagLevel };
  note: string;
}

/** A requirement outside WCAG, given as a manual checklist item. */
export interface Requirement {
  /** Clause or provision number, or a short name, unique within its standard. */
  id: string;
  title: string;
  applies: 'always' | 'conditional';
  /** When it applies; empty when it always applies. */
  condition: string;
  /** What to check, in plain language. */
  check: string;
  /** The scanner's own check that helps with it, if any. */
  automated?: string;
}

export interface Standard {
  id: string;
  name: string;
  shortName: string;
  kind: 'standard' | 'law';
  jurisdiction: Jurisdiction;
  /** draft until checked against every primary source, then reviewed. */
  status: 'draft' | 'reviewed';
  lastReviewed: string;
  sources: Source[];
  scope: string;
  dates: StandardDate[];
  wcag: StandardWcag;
  requirements: Requirement[];
  /** What to check at the next review. */
  reviewNotes: string[];
}

export interface StandardsData {
  title: string;
  description: string;
  lastReviewed: string;
  standards: Standard[];
}

let cache: StandardsData | undefined;

export function standardsData(): StandardsData {
  cache ??= readDataFile('standards.json') as StandardsData;
  return cache;
}

export function standard(id: string): Standard | undefined {
  return standardsData().standards.find((s) => s.id === id);
}

/**
 * The WCAG success criteria a standard includes: those of its version and
 * level, apart from any it leaves out.
 */
export function standardCriteria(s: Standard): Criterion[] {
  const excluded = new Set(s.wcag.excludedCriteria ?? []);
  return criteriaInScope(s.wcag.version, s.wcag.level).filter((c) => !excluded.has(c.id));
}

/**
 * The standard's own number for a WCAG criterion, for standards that
 * repeat the criteria as clauses (EN 301 549 clause 9): "1.1.1" becomes
 * "9.1.1.1". Undefined when the standard has no such numbering.
 */
export function clauseFor(s: Standard, criterionId: string): string | undefined {
  return s.wcag.clauseFormat?.replace('{criterion}', criterionId);
}
