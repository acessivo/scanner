import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import type { DiscoveryInfo } from '../discovery/discover.js';

export type { DiscoveryInfo, RobotsFile, SkippedUrl } from '../discovery/discover.js';
export type { Template } from '../discovery/sample.js';

/** The version of the results format, independent of the tool version. */
export const RESULTS_SCHEMA_VERSION = '1.0.0-draft.2';

export type Outcome = 'fail' | 'needs-review';

export const IMPACTS = ['critical', 'serious', 'moderate', 'minor'] as const;
export type Impact = (typeof IMPACTS)[number];

/**
 * What automation can say about a success criterion. A criterion with no
 * failures is never reported as passed: "no-failures-found" only means the
 * rules that test part of it found nothing.
 */
export type CriterionStatus =
  'fail' | 'needs-review' | 'no-failures-found' | 'not-tested' | 'satisfied-by-errata';

export interface Viewport {
  width: number;
  height: number;
}

export interface ScanSettings {
  wcagVersion: WcagVersion;
  level: WcagLevel;
  bestPractices: boolean;
  viewport: Viewport;
  userAgent: string;
  timeoutMs: number;
  waitAfterLoadMs: number;
  delayMs: number;
  concurrency: number;
  maxScreenshotsPerIssue: number;
}

export interface EngineInfo {
  name: string;
  version: string;
  rulesRun: number;
}

export interface IssueNode {
  /** CSS selector; parts inside iframes or shadow roots are joined with " >>> ". */
  selector: string;
  xpath?: string;
  /** Outer HTML of the element as the engine reported it, with secrets redacted. */
  html: string;
  /** What is wrong or what to check, from the engine. */
  summary: string;
  /** Path of the element screenshot, relative to the output folder. */
  screenshot?: string;
  fingerprint: string;
}

export interface Issue {
  /** Number of the issue in this scan, starting at 1. */
  id: number;
  fingerprint: string;
  engine: string;
  ruleId: string;
  outcome: Outcome;
  impact: Impact | null;
  /** WCAG success criteria; empty for best practices. */
  criteria: string[];
  bestPractice: boolean;
  /** Number of the page in the pages list. */
  page: number;
  pageUrl: string;
  state: string;
  description: string;
  help: string;
  helpUrl: string;
  nodes: IssueNode[];
}

export interface PageResult {
  /** Number of the page in this scan, starting at 1. */
  number: number;
  /** The URL as requested. */
  url: string;
  /** Why the page is in the sample, for example "home page" or "random sample". */
  reasons: string[];
  /** The URL after redirects. */
  finalUrl?: string;
  httpStatus?: number;
  title?: string;
  state: string;
  status: 'scanned' | 'failed';
  error?: string;
  /** Path of the full page screenshot, relative to the output folder. */
  screenshot?: string;
  scannedAt: string;
  failures: number;
  needsReview: number;
}

export interface CriterionResult {
  id: string;
  name: string;
  level: WcagLevel;
  status: CriterionStatus;
  /** Issues with outcome "fail" for this criterion. */
  failures: number;
  /** Issues with outcome "needs-review" for this criterion. */
  needsReview: number;
  /** Rules that test part of this criterion and found something to test. */
  rules: string[];
  understanding: string;
  note?: string;
}

export interface ImpactCounts {
  critical: number;
  serious: number;
  moderate: number;
  minor: number;
  unknown: number;
}

export interface Summary {
  pagesRequested: number;
  pagesScanned: number;
  pagesFailed: number;
  /** WCAG issues with outcome "fail", by impact. */
  failures: ImpactCounts & { total: number; elements: number };
  /** WCAG issues with outcome "needs-review". */
  needsReview: { total: number; elements: number };
  /** Best-practice issues, outside the WCAG results. */
  bestPractices: { total: number; elements: number };
  criteria: Record<CriterionStatus, number>;
}

export interface ScanResults {
  schemaVersion: typeof RESULTS_SCHEMA_VERSION;
  tool: { name: string; version: string; homepage: string; repository: string };
  engines: EngineInfo[];
  browser: { name: string; version: string; userAgent: string };
  settings: ScanSettings;
  /** How the pages were found and chosen. */
  discovery: DiscoveryInfo;
  startedAt: string;
  finishedAt: string;
  disclaimer: string;
  pages: PageResult[];
  issues: Issue[];
  criteria: CriterionResult[];
  summary: Summary;
}
