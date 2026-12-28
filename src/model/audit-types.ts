import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import type { StateIssue } from './merge.js';
import type {
  EngineInfo,
  Impact,
  InBrowserStateName,
  PageInventory,
  ScanResults,
  StateInfo,
} from './types.js';

/**
 * The audit file (schema/audit.v1.json): a manual audit, as the Acessivo
 * Audit extension keeps it, with the automated results it builds on in the
 * scanner's results model. Versioned apart from the results schema.
 */
export const AUDIT_SCHEMA_VERSION = '1.0.0';

/** Why a page is in the sample, in WCAG-EM terms. */
export const SAMPLE_REASONS = [
  'common',
  'essential',
  'template',
  'process',
  'random',
  'other',
] as const;
export type SampleReason = (typeof SAMPLE_REASONS)[number];

/** What stands between a visitor and a page, so the report can say how it was reached. */
export const PAGE_GATES = ['sign-in', 'paywall', 'earlier-steps'] as const;
export type PageGate = (typeof PAGE_GATES)[number];

/** A person's result for a criterion on a page: never decided by automation. */
export const MANUAL_RESULTS = ['pass', 'fail', 'not-applicable', 'not-tested'] as const;
export type ManualResult = (typeof MANUAL_RESULTS)[number];

/** A person's result for a requirement of a standard outside WCAG. */
export const REQUIREMENT_RESULTS = ['met', 'not-met', 'not-applicable', 'not-tested'] as const;
export type RequirementResult = (typeof REQUIREMENT_RESULTS)[number];

/** The auditor's overall outcome for WCAG or a standard. */
export const CONFORMANCE_OUTCOMES = [
  'conforms',
  'partially-conforms',
  'does-not-conform',
  'not-assessed',
] as const;
export type ConformanceOutcome = (typeof CONFORMANCE_OUTCOMES)[number];

/** Where a finding stands in a retest. */
export const RETEST_STATUSES = ['to-retest', 'fixed', 'partly-fixed', 'not-fixed'] as const;
export type RetestStatus = (typeof RETEST_STATUSES)[number];

/** How the audit was started. */
export type AuditStart = 'browser' | 'scan' | 'retest';

export interface AuditDetails {
  siteName: string;
  /** Base URLs in scope; more than one for a public site and a signed-in app on another host. */
  baseUrls: string[];
  /** What is in scope, in the auditor's words. */
  inScope: string;
  /** What is out of scope, in the auditor's words. */
  outOfScope: string;
  auditor: string;
  /** The date of the audit, as YYYY-MM-DD. */
  date: string;
  /** Operating systems, browsers and assistive technologies, with versions. */
  environment: string;
  /** The audit may hold personal data: exports and the report say so. */
  personalData: boolean;
}

/** The WCAG version and level and the standards, as the scanner's profiles give them. */
export interface AuditSelection {
  /** Profile ids; empty when only a WCAG version and level were chosen. */
  profiles: string[];
  wcagVersion: WcagVersion;
  level: WcagLevel;
  /** axe-core's best-practice rules were also run, reported apart from WCAG results. */
  bestPractices: boolean;
}

/** One run of the automated checks in the auditor's browser, on a page, in one state. */
export interface PageRun {
  id: string;
  /** "in-browser", or "in-browser-" and lower case words from the label. */
  state: InBrowserStateName;
  /** How the browser was set up, with label, zoom and signedIn. */
  stateInfo: StateInfo;
  ranAt: string;
  /** The URL and title when the checks ran. */
  url: string;
  title: string;
  engine: EngineInfo;
  /** Rules that found something to test on the page (not inapplicable). */
  applied: string[];
  /** Issues as placeIssues takes them; element screenshots are evidence ids. */
  issues: StateIssue[];
  /** Frames that were not checked, with the reason. */
  framesNotChecked: { url: string; reason: string }[];
  inventory?: PageInventory;
}

/** A person's result for one criterion on one page. */
export interface CriterionRecord {
  result: ManualResult;
  notes: string;
  updatedAt: string;
}

export interface AuditPage {
  id: string;
  url: string;
  title: string;
  addedAt: string;
  /** How the page was reached, for example "signed in as a test customer". */
  reachedBy: string;
  gates: PageGate[];
  /** Pages outside the sample keep their results, marked as such. */
  inSample: boolean;
  reasons: SampleReason[];
  /** More about why the page is in the sample. */
  reasonNote: string;
  runs: PageRun[];
  /** By success criterion number. */
  results: Record<string, CriterionRecord>;
  /**
   * The number of the scanned page this page is, in the audit's scan. Its
   * automated results are then fingerprinted with the scanned page's URL,
   * so the scan's and the browser's match.
   */
  scanPage?: number;
}

/** A complete process (WCAG conformance requirement 3): its steps in order. */
export interface AuditProcess {
  id: string;
  name: string;
  description: string;
  /** Each step is a page of the audit; steps may share a URL and are told apart by name. */
  steps: { pageId: string; name: string; screenshot?: string }[];
}

/** The scan the audit started from, or one loaded into it. */
export interface AuditScan {
  /** Its results.json as the scanner wrote it. */
  results: ScanResults;
  /** The folder or zip file it was read from. */
  source: string;
  importedAt: string;
  /** Evidence ids of the scan's screenshots, by their path in the output folder. */
  evidence: Record<string, string>;
}

/** An element a finding is about. */
export interface PickedElement {
  selector: string;
  xpath?: string;
  /** Outer HTML, redacted. */
  html: string;
  name?: string;
  role?: string;
  /** Evidence id of a screenshot of the element. */
  screenshot?: string;
}

/** A failure recorded by the auditor. */
export interface Finding {
  id: string;
  /** Success criteria, one or more. */
  criteria: string[];
  /** Ids of the pages it is on; more than one for a site-wide finding. */
  pageIds: string[];
  elements: PickedElement[];
  title: string;
  description: string;
  /** Who is affected and how. */
  userImpact: string;
  severity: Impact;
  /** The assistive technology and browser it was found with. */
  foundWith: string;
  steps: string;
  recommendation: string;
  /** A short screen reader transcript, typed by the auditor. */
  transcript: string;
  /** Evidence ids of screenshots. */
  evidence: string[];
  /** Set when the finding confirms an automated result: that result's fingerprint. */
  fromIssue?: string;
  /** A stable identity built like the scanner's fingerprints, for retests. */
  fingerprint: string;
  createdAt: string;
  updatedAt: string;
}

/** What the auditor decided about one automated result on one page. */
export interface Review {
  /** The automated result's fingerprint, as placeIssues gives it. */
  fingerprint: string;
  pageId: string;
  /**
   * confirmed: a failure, recorded as a finding; rejected: a false
   * positive; passed: a "needs review" item that passes.
   */
  decision: 'confirmed' | 'rejected' | 'passed';
  reason: string;
  findingId?: string;
  decidedAt: string;
}

/** A person's result for a requirement of a selected standard outside WCAG. */
export interface RequirementRecord {
  /** The standard's id in data/standards.json. */
  standard: string;
  /** The requirement's id within the standard. */
  requirement: string;
  result: RequirementResult;
  notes: string;
  updatedAt: string;
}

/** The auditor's outcome: never decided by the tools. */
export interface AuditOutcome {
  /** One per target: "wcag" for the WCAG version and level, or a standard's id. */
  conformance: { target: string; outcome: ConformanceOutcome; note: string }[];
  /** The auditor's summary of the audit. */
  summary: string;
  recordedAt: string;
}

/** An earlier finding, in a retest. */
export interface RetestItem {
  /** The finding's fingerprint in the earlier audit. */
  fingerprint: string;
  title: string;
  criteria: string[];
  severity: Impact;
  /** Addresses of the pages it was on. */
  pageUrls: string[];
  status: RetestStatus;
  notes: string;
  /** Evidence ids of new screenshots. */
  evidence: string[];
  /** The finding in this audit that it still is, when not fixed. */
  findingId?: string;
  updatedAt?: string;
}

/** The earlier audit a retest compares with. */
export interface AuditRetest {
  earlier: { id: string; date: string; siteName: string; auditor: string };
  findings: RetestItem[];
}

/** A screenshot or other file kept with the audit, in evidence/ next to audit.json. */
export interface EvidenceFile {
  id: string;
  /** For example "image/png". */
  type: string;
  /** Its path next to audit.json: "evidence/<name>". */
  file: string;
  createdAt: string;
  /** It went through the redaction step. */
  redacted: boolean;
  /** What it shows, written by the auditor: its text alternative in reports. */
  caption?: string;
  /** The page it was taken from. */
  url?: string;
}

export interface AuditFile {
  schemaVersion: typeof AUDIT_SCHEMA_VERSION;
  /** The tool that wrote the audit, with the scanner version it used. */
  tool: {
    name: string;
    version: string;
    homepage?: string;
    repository?: string;
    scannerVersion?: string;
  };
  id: string;
  createdAt: string;
  updatedAt: string;
  start: AuditStart;
  details: AuditDetails;
  selection: AuditSelection;
  /** In the order the auditor added them; numbered from 1 in reports. */
  pages: AuditPage[];
  processes: AuditProcess[];
  findings: Finding[];
  reviews: Review[];
  requirements: RequirementRecord[];
  evidence: EvidenceFile[];
  outcome?: AuditOutcome;
  retest?: AuditRetest;
  scan?: AuditScan;
}
