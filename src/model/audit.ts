import { axeRule } from '../data/axe-rules.js';
import { selectProfiles } from '../data/profiles.js';
import type { Requirement, Standard } from '../data/standards.js';
import { standardCriteria } from '../data/standards.js';
import { compareCriteria, criteriaInScope, criterionName } from '../data/wcag.js';
import type { WcagLevel } from '../data/wcag.js';
import { placeIssues } from '../engines/axe-results.js';
import { MANUAL_RESULTS } from './audit-types.js';
import type {
  AuditFile,
  AuditOutcome,
  AuditPage,
  CriterionRecord,
  EvidenceFile,
  Finding,
  ManualResult,
  RequirementRecord,
  RetestItem,
  Review,
} from './audit-types.js';
import { mergeStates } from './merge.js';
import { criteriaResults, orderIssues } from './summary.js';
import type { CriterionResult, CriterionStatus, Issue, PageResult, ScanResults } from './types.js';
import { IMPACTS, isInBrowserState } from './types.js';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks that a parsed file is an audit file in version 1 of the audit
 * schema, enough to render it, and returns it. Throws with the problems
 * found otherwise. Validate against schema/audit.v1.json for a full check.
 */
export function checkAudit(value: unknown): AuditFile {
  if (!isObject(value)) throw new Error('This is not an audit file: it is not a JSON object.');
  if (Array.isArray(value.issues) && !('findings' in value)) {
    throw new Error('This is a results.json of a scan, not an audit file.');
  }
  const version = value.schemaVersion;
  if (typeof version !== 'string' || !/^1\.\d+\.\d+/.test(version)) {
    throw new Error(
      `This is not an audit file in version 1 of the audit schema (schemaVersion ${JSON.stringify(version ?? null)}).`,
    );
  }
  const problems: string[] = [];
  if (typeof value.id !== 'string' || value.id === '') problems.push('it has no id');
  if (!isObject(value.tool) || typeof value.tool.name !== 'string')
    problems.push('it does not say which tool wrote it');
  if (!isObject(value.details) || !Array.isArray(value.details.baseUrls))
    problems.push('its details are missing');
  if (
    !isObject(value.selection) ||
    typeof value.selection.wcagVersion !== 'string' ||
    typeof value.selection.level !== 'string'
  )
    problems.push('its WCAG version and level are missing');
  for (const list of [
    'pages',
    'processes',
    'findings',
    'reviews',
    'requirements',
    'evidence',
  ] as const) {
    if (!Array.isArray(value[list])) problems.push(`its ${list} are missing`);
  }
  if (problems.length > 0) {
    throw new Error(`This audit file cannot be read: ${problems.join(', ')}.`);
  }
  return value as unknown as AuditFile;
}

/** The scanned page an audit page is linked to. */
export function scannedPageOf(audit: AuditFile, page: AuditPage): PageResult | undefined {
  if (page.scanPage === undefined) return undefined;
  return audit.scan?.results.pages.find((p) => p.number === page.scanPage);
}

/**
 * A scan's issues on one scanned page: its own, and the site-wide ones found
 * on it, with only the elements reported there.
 */
export function scanIssuesOn(results: ScanResults, number: number): Omit<Issue, 'id'>[] {
  const issues: Omit<Issue, 'id'>[] = [];
  for (const issue of results.issues) {
    const rest: Omit<Issue, 'id'> & { id?: number } = { ...issue };
    delete rest.id;
    if (issue.pages === undefined) {
      if (issue.page === number) issues.push(rest);
    } else if (issue.pages.includes(number)) {
      const nodes = issue.nodes.filter((n) => n.pages === undefined || n.pages.includes(number));
      if (nodes.length > 0) issues.push({ ...rest, nodes });
    }
  }
  return issues;
}

/** The page's number in the audit, from 1. */
export function auditPageNumber(audit: AuditFile, pageId: string): number {
  return audit.pages.findIndex((p) => p.id === pageId) + 1;
}

/**
 * The URL a page's automated results are fingerprinted with: the scanned
 * page's, when the page is linked to one.
 */
export function auditFingerprintUrl(audit: AuditFile, page: AuditPage): string {
  return scannedPageOf(audit, page)?.url ?? page.url;
}

/** Two results with the same fingerprint, from the scan and the browser, as one. */
function combine(a: Omit<Issue, 'id'>, b: Omit<Issue, 'id'>): Omit<Issue, 'id'> {
  const nodes = new Map(a.nodes.map((n) => [n.fingerprint, n]));
  for (const n of b.nodes) {
    const known = nodes.get(n.fingerprint);
    nodes.set(
      n.fingerprint,
      known ? { ...known, states: [...new Set([...known.states, ...n.states])] } : n,
    );
  }
  return { ...a, states: [...new Set([...a.states, ...b.states])], nodes: [...nodes.values()] };
}

/**
 * The automated results of an audit page, from the scan it is linked to and
 * from every run in the browser, merged across states and placed with
 * fingerprints as the scanner places them. A result found by both is given
 * once, with the states of both. Numbered from 1 on the page.
 */
export function auditPageIssues(audit: AuditFile, page: AuditPage): Issue[] {
  const number = auditPageNumber(audit, page.id);
  const merged = mergeStates(page.runs.map((r) => ({ state: r.state, issues: r.issues })));
  const fromBrowser = placeIssues(merged, number, auditFingerprintUrl(audit, page));
  const scanned = scannedPageOf(audit, page);
  const fromScan =
    scanned && audit.scan
      ? scanIssuesOn(audit.scan.results, scanned.number).map((i) => ({
          ...i,
          page: number,
          pageUrl: scanned.url,
        }))
      : [];
  const byFingerprint = new Map<string, Omit<Issue, 'id'>>();
  for (const issue of [...fromScan, ...fromBrowser]) {
    const known = byFingerprint.get(issue.fingerprint);
    byFingerprint.set(issue.fingerprint, known ? combine(known, issue) : issue);
  }
  return orderIssues([...byFingerprint.values()]).map((issue) => {
    // A site-wide issue of the scan is given here for this page alone.
    const one: Issue = {
      ...issue,
      nodes: issue.nodes.map((node) => {
        const n = { ...node };
        delete n.pages;
        return n;
      }),
    };
    delete one.pages;
    return one;
  });
}

/**
 * What automation says about each criterion in scope on an audit page:
 * never a pass, "no-failures-found" at best.
 */
export function auditPageCriteria(audit: AuditFile, page: AuditPage): CriterionResult[] {
  const rulesByCriterion = new Map<string, Set<string>>();
  const add = (criterion: string, rule: string): void => {
    rulesByCriterion.set(criterion, (rulesByCriterion.get(criterion) ?? new Set()).add(rule));
  };
  for (const rule of new Set(page.runs.flatMap((r) => r.applied))) {
    for (const c of axeRule(rule)?.criteria ?? []) add(c, rule);
  }
  // The scan keeps the rules that applied per criterion across the site,
  // not per page: they stand for a scanned page's.
  if (scannedPageOf(audit, page)?.status === 'scanned') {
    for (const c of audit.scan?.results.criteria ?? []) for (const r of c.rules) add(c.id, r);
  }
  return criteriaResults(
    audit.selection.wcagVersion,
    audit.selection.level,
    auditPageIssues(audit, page),
    new Map([...rulesByCriterion].map(([c, rules]) => [c, [...rules].sort()])),
  );
}

/** Where an automated result came from: the scan, a run in the browser, or both. */
export type AutomatedSource = 'scan' | 'browser' | 'both';

/** An automated result on an audit page, with what the auditor decided about it. */
export interface AuditIssue {
  /** Numbered across the audit, in page order. */
  issue: Issue;
  source: AutomatedSource;
  review?: Review;
}

export interface AuditPageView {
  /** The page's number in the audit, from 1. */
  number: number;
  page: AuditPage;
  /** The scanned page it is linked to. */
  scanned?: PageResult;
  issues: AuditIssue[];
  /** What automation says about each criterion in scope on the page. */
  automated: CriterionResult[];
  /** Findings on the page, by their number. */
  findings: number[];
}

export interface AuditFindingView {
  /** Numbered from 1, in the order of the report: by criterion, then severity. */
  number: number;
  finding: Finding;
  /** Numbers of the pages it is on. */
  pages: number[];
  /** Automated results it confirms, by their numbers. */
  confirms: number[];
}

export interface AuditCriterionView {
  id: string;
  name: string;
  level: WcagLevel;
  understanding: string;
  /**
   * The auditor's result across the pages in the sample: "fail" when it
   * fails on any page; "not-tested" while any page has no result; "pass"
   * when it passes on at least one page and does not apply on the others;
   * "not-applicable" when it applies on none.
   */
  result: ManualResult;
  /** The result on each page in the sample, in page order. */
  pages: { number: number; record: CriterionRecord | undefined }[];
  /** Findings for this criterion, by their numbers. */
  findings: number[];
  /** What automation found across the sample, the worst status on any page. */
  automated: CriterionStatus;
  /** Automated results for this criterion, by their numbers. */
  issues: number[];
}

export interface AuditStandardView {
  standard: Standard;
  /** How many of its criteria have each result from the auditor. */
  counts: Record<ManualResult, number>;
  /** Its criteria in this audit, in order, with the clause number when it has one. */
  criteria: string[];
  /** Criteria it includes that are outside the audit's WCAG version and level. */
  outsideScope: string[];
  requirements: { requirement: Requirement; record?: RequirementRecord }[];
  outcome?: AuditOutcome['conformance'][number];
}

export interface AuditGaps {
  /** Criteria on pages in the sample with no result from the auditor. */
  notTested: number;
  /** Automated results on pages in the sample that nobody reviewed. */
  unreviewed: number;
  /** Requirements outside WCAG with no result. */
  requirementsNotTested: number;
  /** The auditor has not recorded an outcome for WCAG and every standard. */
  outcomeMissing: boolean;
  /** Earlier findings not retested yet. */
  toRetest: number;
}

export interface AuditRetestView {
  fixed: RetestItem[];
  partlyFixed: RetestItem[];
  notFixed: RetestItem[];
  toRetest: RetestItem[];
  /** Findings of this audit that were not in the earlier one, by their numbers. */
  newFindings: number[];
}

/** Everything the audit reports show, worked out once from the audit file. */
export interface AuditView {
  audit: AuditFile;
  /** Every page, in the audit's order. */
  pages: AuditPageView[];
  /** The pages in the sample. */
  sample: AuditPageView[];
  criteria: AuditCriterionView[];
  findings: AuditFindingView[];
  /** Automated results on pages in the sample, by what the auditor decided. */
  automated: {
    confirmed: AuditIssue[];
    rejected: AuditIssue[];
    passed: AuditIssue[];
    unreviewed: AuditIssue[];
  };
  /** The outcome for the WCAG version and level, when recorded. */
  wcagOutcome?: AuditOutcome['conformance'][number];
  standards: AuditStandardView[];
  gaps: AuditGaps;
  retest?: AuditRetestView;
  /** Evidence files by id. */
  evidence: Map<string, EvidenceFile>;
}

const STATUS_ORDER: CriterionStatus[] = [
  'fail',
  'needs-review',
  'no-failures-found',
  'not-tested',
  'satisfied-by-errata',
];

function worst(statuses: CriterionStatus[]): CriterionStatus {
  for (const s of STATUS_ORDER) if (statuses.includes(s)) return s;
  return 'not-tested';
}

/** The auditor's result across pages (see AuditCriterionView.result). */
export function combinedResult(results: ManualResult[]): ManualResult {
  if (results.includes('fail')) return 'fail';
  if (results.length === 0 || results.includes('not-tested')) return 'not-tested';
  if (results.includes('pass')) return 'pass';
  return 'not-applicable';
}

function sourceOf(issue: Issue): AutomatedSource {
  const browser = issue.states.filter((s) => isInBrowserState(s)).length;
  if (browser === 0) return 'scan';
  return browser === issue.states.length ? 'browser' : 'both';
}

function countResults(results: ManualResult[]): Record<ManualResult, number> {
  const counts = Object.fromEntries(MANUAL_RESULTS.map((r) => [r, 0])) as Record<
    ManualResult,
    number
  >;
  for (const r of results) counts[r] += 1;
  return counts;
}

/** Works out what the audit reports show from an audit file. */
export function auditView(audit: AuditFile): AuditView {
  const { wcagVersion, level } = audit.selection;
  const inScope = criteriaInScope(wcagVersion, level);
  let nextIssue = 1;
  const pages: AuditPageView[] = audit.pages.map((page, index) => {
    const scanned = scannedPageOf(audit, page);
    const issues = auditPageIssues(audit, page).map((issue): AuditIssue => {
      const review = audit.reviews.find(
        (r) => r.pageId === page.id && r.fingerprint === issue.fingerprint,
      );
      return {
        issue: { ...issue, id: nextIssue++ },
        source: sourceOf(issue),
        ...(review ? { review } : {}),
      };
    });
    return {
      number: index + 1,
      page,
      ...(scanned ? { scanned } : {}),
      issues,
      automated: auditPageCriteria(audit, page),
      findings: [],
    };
  });
  const byId = new Map(pages.map((p) => [p.page.id, p]));
  const sample = pages.filter((p) => p.page.inSample);

  const severity = (f: Finding): number => IMPACTS.indexOf(f.severity);
  const firstPage = (f: Finding): number =>
    Math.min(...f.pageIds.map((id) => byId.get(id)?.number ?? Infinity));
  const findings: AuditFindingView[] = [...audit.findings]
    .sort(
      (a, b) =>
        compareCriteria(
          [...a.criteria].sort(compareCriteria)[0] ?? '9.9.9',
          [...b.criteria].sort(compareCriteria)[0] ?? '9.9.9',
        ) ||
        severity(a) - severity(b) ||
        firstPage(a) - firstPage(b) ||
        a.createdAt.localeCompare(b.createdAt),
    )
    .map((finding, index) => {
      const onPages = finding.pageIds
        .map((id) => byId.get(id)?.number)
        .filter((n): n is number => n !== undefined)
        .sort((a, b) => a - b);
      const confirms = pages.flatMap((p) =>
        p.issues
          .filter(
            (i) =>
              i.review?.findingId === finding.id ||
              (finding.fromIssue !== undefined &&
                i.issue.fingerprint === finding.fromIssue &&
                finding.pageIds.includes(p.page.id)),
          )
          .map((i) => i.issue.id),
      );
      return { number: index + 1, finding, pages: onPages, confirms: [...new Set(confirms)] };
    });
  for (const f of findings) {
    for (const n of f.pages) pages[n - 1]?.findings.push(f.number);
  }

  const criteria: AuditCriterionView[] = inScope.map((c) => {
    const onPages = sample.map((p) => ({ number: p.number, record: p.page.results[c.id] }));
    const automatedStatuses = sample
      .map((p) => p.automated.find((a) => a.id === c.id)?.status)
      .filter((s): s is CriterionStatus => s !== undefined);
    return {
      id: c.id,
      name: criterionName(c, wcagVersion),
      level: c.level,
      understanding: c.understanding,
      result: combinedResult(onPages.map((p) => p.record?.result ?? 'not-tested')),
      pages: onPages,
      findings: findings
        .filter(
          (f) =>
            f.finding.criteria.includes(c.id) &&
            f.pages.some((n) => pages[n - 1]?.page.inSample === true),
        )
        .map((f) => f.number),
      automated: c.id === '4.1.1' ? 'satisfied-by-errata' : worst(automatedStatuses),
      issues: sample.flatMap((p) =>
        p.issues
          .filter((i) => !i.issue.bestPractice && i.issue.criteria.includes(c.id))
          .map((i) => i.issue.id),
      ),
    };
  });
  const criterionById = new Map(criteria.map((c) => [c.id, c]));

  const sampleIssues = sample.flatMap((p) => p.issues);
  const automated = {
    confirmed: sampleIssues.filter((i) => i.review?.decision === 'confirmed'),
    rejected: sampleIssues.filter((i) => i.review?.decision === 'rejected'),
    passed: sampleIssues.filter((i) => i.review?.decision === 'passed'),
    unreviewed: sampleIssues.filter((i) => !i.review),
  };

  const outcomes = audit.outcome?.conformance ?? [];
  const wcagOutcome = outcomes.find((o) => o.target === 'wcag');
  const selected =
    audit.selection.profiles.length > 0 ? selectProfiles(audit.selection.profiles).standards : [];
  const standards: AuditStandardView[] = selected.map((s) => {
    const ids = standardCriteria(s).map((c) => c.id);
    const tested = ids.filter((id) => criterionById.has(id));
    const outcome = outcomes.find((o) => o.target === s.id);
    return {
      standard: s,
      counts: countResults(tested.map((id) => criterionById.get(id)?.result ?? 'not-tested')),
      criteria: tested,
      outsideScope: ids.filter((id) => !criterionById.has(id)),
      requirements: s.requirements.map((requirement) => {
        const record = audit.requirements.find(
          (r) => r.standard === s.id && r.requirement === requirement.id,
        );
        return { requirement, ...(record ? { record } : {}) };
      }),
      ...(outcome ? { outcome } : {}),
    };
  });

  const outcomeMissing =
    !audit.outcome ||
    [wcagOutcome, ...standards.map((s) => s.outcome)].some(
      (o) => o === undefined || o.outcome === 'not-assessed',
    );
  const gaps: AuditGaps = {
    notTested: criteria.reduce(
      (n, c) =>
        n + c.pages.filter((p) => (p.record?.result ?? 'not-tested') === 'not-tested').length,
      0,
    ),
    unreviewed: automated.unreviewed.length,
    requirementsNotTested: standards.reduce(
      (n, s) =>
        n +
        s.requirements.filter((r) => (r.record?.result ?? 'not-tested') === 'not-tested').length,
      0,
    ),
    outcomeMissing,
    toRetest: audit.retest?.findings.filter((f) => f.status === 'to-retest').length ?? 0,
  };

  let retest: AuditRetestView | undefined;
  if (audit.retest) {
    const items = audit.retest.findings;
    const earlier = new Set(items.map((i) => i.fingerprint));
    const carried = new Set(items.map((i) => i.findingId).filter((id) => id !== undefined));
    retest = {
      fixed: items.filter((i) => i.status === 'fixed'),
      partlyFixed: items.filter((i) => i.status === 'partly-fixed'),
      notFixed: items.filter((i) => i.status === 'not-fixed'),
      toRetest: items.filter((i) => i.status === 'to-retest'),
      newFindings: findings
        .filter((f) => !carried.has(f.finding.id) && !earlier.has(f.finding.fingerprint))
        .map((f) => f.number),
    };
  }

  return {
    audit,
    pages,
    sample,
    criteria,
    findings,
    automated,
    ...(wcagOutcome ? { wcagOutcome } : {}),
    standards,
    gaps,
    ...(retest ? { retest } : {}),
    evidence: new Map(audit.evidence.map((e) => [e.id, e])),
  };
}

/** Whether the audit has gaps to warn about before its report is used. */
export function hasGaps(gaps: AuditGaps): boolean {
  return (
    gaps.notTested > 0 ||
    gaps.unreviewed > 0 ||
    gaps.requirementsNotTested > 0 ||
    gaps.outcomeMissing ||
    gaps.toRetest > 0
  );
}
