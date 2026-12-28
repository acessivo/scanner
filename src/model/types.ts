import type {
  Jurisdiction,
  Requirement,
  Source,
  StandardDate,
  StandardWcag,
} from '../data/standards.js';
import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import type { StatementFacts } from '../checks/statement.js';
import type { DiscoveryInfo } from '../discovery/discover.js';

export type { DiscoveryInfo, RobotsFile, SkippedUrl } from '../discovery/discover.js';
export type { StatementFacts } from '../checks/statement.js';
export type { Template } from '../discovery/sample.js';

/** The version of the results format, independent of the tool version. */
export const RESULTS_SCHEMA_VERSION = '1.0.0-draft.14';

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

/**
 * The browser set-ups the scanner scans a page in. "desktop" is always
 * scanned; the others are extra states (SCANNER.md section 5).
 */
export const STATE_NAMES = [
  'desktop',
  'mobile',
  'dark',
  'reduced-motion',
  'forced-colors',
] as const;
export type ScannerStateName = (typeof STATE_NAMES)[number];

/**
 * The state of checks run in a person's own browser rather than by the
 * scanner, such as by the Acessivo Audit extension: "in-browser", or
 * "in-browser-" and lower case words joined with hyphens for more runs on
 * the same page ("in-browser-menu-expanded").
 */
export const IN_BROWSER_STATE = 'in-browser';
export type InBrowserStateName = typeof IN_BROWSER_STATE | `${typeof IN_BROWSER_STATE}-${string}`;

export type StateName = ScannerStateName | InBrowserStateName;

const IN_BROWSER_PATTERN = /^in-browser(-[a-z0-9]+)*$/;

/** Whether a string is a valid state name. */
export function isStateName(name: string): name is StateName {
  return (STATE_NAMES as readonly string[]).includes(name) || IN_BROWSER_PATTERN.test(name);
}

/** Whether a state is one of checks run in a person's own browser. */
export function isInBrowserState(name: StateName): name is InBrowserStateName {
  return IN_BROWSER_PATTERN.test(name);
}

/** How the browser was set up for a state. */
export interface StateInfo {
  name: StateName;
  /** The device emulated, for the mobile state. */
  device?: string;
  viewport: Viewport;
  /** The screen size the page sees, in CSS pixels. */
  screen: Viewport;
  deviceScaleFactor: number;
  isMobile: boolean;
  hasTouch: boolean;
  colorScheme: 'light' | 'dark';
  reducedMotion: 'no-preference' | 'reduce';
  forcedColors: 'none' | 'active';
  userAgent: string;
  /** In-browser states: what the person set up before the checks ran, for example "menu expanded". */
  label?: string;
  /** In-browser states: the browser zoom level, in percent. */
  zoom?: number;
  /** In-browser states: the checks ran in the person's own signed-in session. */
  signedIn?: boolean;
}

/** What to do with cookie banners (SCANNER.md section 5). */
export type ConsentMode = 'reject' | 'accept' | 'hide' | 'leave';

/** What happened with the cookie banner in one state. */
export interface ConsentRecord {
  state: StateName;
  /** The page the banner was audited on: the first page scanned in the state. */
  page: number;
  found: boolean;
  /** The consent management platform, when known. */
  platform?: string;
  /** How the banner was found: a known platform, or by its look. */
  how?: 'platform' | 'heuristic';
  /** The page has the IAB Transparency and Consent Framework API. */
  tcf?: boolean;
  /** The banner's selector; parts inside an iframe are joined with " >>> ". */
  selector?: string;
  /** Path of a screenshot of the page with the banner showing. */
  screenshot?: string;
  /** The banner covers or blocks the page. */
  modal?: boolean;
  /** Presses of Tab from the start of the page to reach the banner; null when it was not reached. */
  tabStops?: number | null;
  /** How the banner was dealt with. */
  dismissedBy: 'keyboard' | 'click' | 'function' | 'hidden' | 'left' | 'none';
  /** The label of the control used. */
  control?: string;
  /** Why the scanner fell back to hiding the banner, and other remarks. */
  note?: string;
  /** Pop-ups closed with --dismiss on this page, and how. */
  popups: { selector: string; closedBy: 'keyboard' | 'click' | 'still open' }[];
}

/** Rule engines the scanner can run (SCANNER.md section 6). */
export const ENGINE_NAMES = ['axe', 'ibm'] as const;
export type EngineName = (typeof ENGINE_NAMES)[number];

export interface ScanSettings {
  /**
   * The profiles selected (SCANNER.md section 4), for example
   * ["uk-public-sector"]; empty when only a WCAG version and level were given.
   */
  profiles: string[];
  wcagVersion: WcagVersion;
  level: WcagLevel;
  bestPractices: boolean;
  /** The desktop viewport, also used by the dark, reduced motion and forced colours states. */
  viewport: Viewport;
  userAgent: string;
  /** Every state scanned, desktop first. */
  states: StateInfo[];
  /** BCP 47 language tag the browser uses for its languages, Accept-Language and Intl. */
  locale: string;
  /** IANA time zone the browser uses. */
  timezone: string;
  /** Whether pages were scrolled through after loading, to load lazy content. */
  scroll: boolean;
  /** The rule engines run: "axe" (axe-core) and "ibm" (IBM Equal Access). */
  engines: EngineName[];
  /** Cookie banners: what to do with them, the control to use, and pop-up close controls. */
  consent: { mode: ConsentMode; selector?: string; dismiss: string[] };
  timeoutMs: number;
  waitAfterLoadMs: number;
  delayMs: number;
  concurrency: number;
  maxScreenshotsPerIssue: number;
}

export interface BrowserInfo {
  name: string;
  /**
   * Playwright channel: "chromium" (the bundled build), "chrome" or
   * "msedge"; "custom" when a library user started the browser.
   */
  channel: string;
  version: string;
  /** false when the browser ran in a visible window (--headed). */
  headless: boolean;
  userAgent: string;
  /** The stealth plugin was loaded (--stealth). */
  stealth: boolean;
  /** playwright-extra and the plugins it loaded, with their versions; empty without plugins. */
  plugins: { name: string; version: string }[];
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
  /** The states in which the engine reported this element. */
  states: StateName[];
  /** In a site-wide issue: the pages this element was reported on. */
  pages?: number[];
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
  /** Number of the page in the pages list; for a site-wide issue, the first of its pages. */
  page: number;
  pageUrl: string;
  /**
   * Set on site-wide issues only: the pages the issue was found on, in
   * order. A site-wide issue groups the elements its rule reports on more
   * than one page (the same selector and HTML), such as a header logo.
   */
  pages?: number[];
  /** Set when the scan was compared with a baseline (--baseline). */
  baseline?: IssueBaseline;
  /** The states in which the issue was found: every state of its elements. */
  states: StateName[];
  /** Set when the issue is in a cookie banner or a pop-up rather than the page itself. */
  component?: 'consent banner' | 'pop-up';
  /**
   * Rules of other engines that reported some of the same elements for the
   * same success criteria; their messages are added to those elements.
   */
  alsoFoundBy?: { engine: string; ruleId: string; help: string; helpUrl: string }[];
  description: string;
  help: string;
  helpUrl: string;
  nodes: IssueNode[];
}

/** The kind of gate a page is behind (SCANNER.md section 5). */
export type GateKind = 'age' | 'paywall' | 'sign-in';

/** A pop-up that covered most of the screen or held focus when the page was audited. */
export interface CoveredMarker {
  /** The pop-up's selector. */
  selector: string;
  /** Its accessible name, heading or first words, when it has any. */
  label?: string;
  /** The share of the viewport it covers, in percent. */
  share: number;
  /** It is a modal dialog, which holds focus. */
  modal: boolean;
  /** Path of a screenshot of the viewport with the pop-up showing. */
  screenshot?: string;
}

/** The focus order the keyboard walk recorded on a page (SCANNER.md section 6). */
export interface FocusOrder {
  /** Focus stops recorded. */
  stops: number;
  /** Focus went through the whole page and back to the start. */
  complete: boolean;
  /** Focus was trapped: it stopped moving, or went round a few elements. */
  trapped?: boolean;
  /** Why the walk stopped early, when it did. */
  note?: string;
  /** Path of a full page screenshot with the focus stops numbered. */
  screenshot?: string;
  /** The focus stops in order; excluded stops are in a part left out of the checks (a cookie banner left showing). */
  sequence: { selector: string; label: string; excluded?: boolean }[];
}

/** The kinds of things the page inventory lists (SCANNER.md section 8). */
export const INVENTORY_KINDS = [
  'images',
  'media',
  'headings',
  'landmarks',
  'links',
  'controls',
  'forms',
  'dynamic',
  'pointer',
  'timing',
  'hover',
  'documents',
  'tables',
  'language',
] as const;
export type InventoryKind = (typeof INVENTORY_KINDS)[number];

/**
 * What a page contains, for the manual guidelines: each list keeps the
 * first items in document order (at most INVENTORY_MAX), and counts has
 * how many were found. Names are a simplified accessible name.
 */
export interface PageInventory {
  /** The lang attribute of the page, empty when missing. */
  pageLang: string;
  images: {
    selector: string;
    tag: string;
    src?: string;
    /** The alt attribute; null when missing. */
    alt: string | null;
    name: string;
    /** Marked as decorative: alt="" or role presentation or none. */
    decorative: boolean;
    width: number;
    height: number;
    /** Inside a link or button, so its name names the control. */
    inLink: boolean;
  }[];
  media: {
    selector: string;
    kind: 'video' | 'audio' | 'embedded player';
    src?: string;
    name: string;
    autoplay: boolean;
    controls: boolean;
    muted: boolean;
    tracks: { kind: string; lang?: string; label?: string }[];
  }[];
  headings: { selector: string; level: number; text: string }[];
  landmarks: { selector: string; role: string; name: string }[];
  links: { selector: string; name: string; href: string; newWindow: boolean }[];
  controls: { selector: string; role: string; name: string; visibleText: string }[];
  forms: {
    selector: string;
    type: string;
    label: string;
    hasLabelElement: boolean;
    required: boolean;
    autocomplete?: string;
    instructions?: string;
    placeholder?: string;
  }[];
  dynamic: { selector: string; kind: string; name: string; shown: boolean }[];
  pointer: { selector: string; kind: string; name: string }[];
  timing: { selector: string; kind: string; text: string }[];
  hover: { selector: string; kind: string; text: string }[];
  documents: { selector: string; name: string; href: string; type: string }[];
  tables: { selector: string; caption: string; rows: number; headers: number; layout: boolean }[];
  language: { selector: string; lang: string; text: string }[];
  counts: Record<InventoryKind, number>;
}

/** The result of loading and checking a page in one state. */
export interface PageStateResult {
  state: StateName;
  /**
   * "blocked" when the site refused the scanner (HTTP 403 or 429) or showed
   * a bot challenge; "gated" when it is behind an age gate, a paywall or a
   * sign-in wall. Neither is audited.
   */
  status: 'scanned' | 'failed' | 'blocked' | 'gated';
  /** Why the page could not be scanned, or why it looks blocked or gated. */
  error?: string;
  /** The kind of gate, when status is "gated". */
  gate?: GateKind;
  /** Set when a pop-up covered most of the screen or held focus during the audit. */
  covered?: CoveredMarker;
  /** The focus order from the keyboard walk, on desktop. */
  focusOrder?: FocusOrder;
  /** What the page contains, for the manual guidelines, on desktop. */
  inventory?: PageInventory;
  /** On desktop, for a page that looks like an accessibility statement: the items found in it. */
  statement?: StatementFacts;
  /** The URL after redirects. */
  finalUrl?: string;
  httpStatus?: number;
  title?: string;
  /** Path of the full page screenshot, relative to the output folder. */
  screenshot?: string;
  scannedAt: string;
  /** WCAG issues with outcome "fail" found in this state. */
  failures: number;
  /** WCAG issues with outcome "needs-review" found in this state. */
  needsReview: number;
}

export interface PageResult {
  /** Number of the page in this scan, starting at 1. */
  number: number;
  /** The URL as requested. */
  url: string;
  /** Why the page is in the sample, for example "home page" or "random sample". */
  reasons: string[];
  /** The URL after redirects, in the first state scanned. */
  finalUrl?: string;
  httpStatus?: number;
  title?: string;
  /**
   * "scanned" when at least one state was scanned; otherwise "blocked" when
   * a state was blocked, "gated" when a state was behind a gate, and
   * "failed" when none was.
   */
  status: 'scanned' | 'failed' | 'blocked' | 'gated';
  /** Why the page could not be scanned or looks blocked or gated, when no state was scanned. */
  error?: string;
  /** One result per state, in the order of settings.states. */
  states: PageStateResult[];
  /** WCAG issues with outcome "fail" on this page, in any state. */
  failures: number;
  /** WCAG issues with outcome "needs-review" on this page, in any state. */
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
  /** Pages blocked by the site in every state (not counted in pagesFailed). */
  pagesBlocked: number;
  /** Pages behind an age gate, a paywall or a sign-in wall in every state (not counted in pagesFailed). */
  pagesGated: number;
  /** Scanned pages that a pop-up covered in at least one state; they are still counted as scanned. */
  pagesCovered: number;
  /** States that could not be scanned or were blocked, on pages scanned in other states. */
  statesFailed: number;
  /** WCAG issues with outcome "fail", by impact. */
  failures: ImpactCounts & { total: number; elements: number };
  /** WCAG issues with outcome "needs-review". */
  needsReview: { total: number; elements: number };
  /** Best-practice issues, outside the WCAG results. */
  bestPractices: { total: number; elements: number };
  criteria: Record<CriterionStatus, number>;
}

/** How an issue compares with the baseline scan. */
export interface IssueBaseline {
  /**
   * "new" when none of its elements were reported in the baseline,
   * "existing" when some or all were, and "not-compared" when it is only on
   * pages the baseline did not scan.
   */
  status: 'new' | 'existing' | 'not-compared';
  /** Elements, on pages both scans covered, that the baseline did not report (per page). */
  newElements: number;
}

/** An issue of the baseline that the later scan no longer reports. */
export interface FixedIssue {
  fingerprint: string;
  engine: string;
  ruleId: string;
  outcome: Outcome;
  impact: Impact | null;
  criteria: string[];
  bestPractice: boolean;
  component?: 'consent banner' | 'pop-up';
  help: string;
  helpUrl: string;
  /** The pages it was reported on in the baseline. */
  pageUrls: string[];
  /** Elements it had in the baseline, counted once per page. */
  elements: number;
}

/** The result of comparing two scans of the same site (SCANNER.md section 5). */
export interface Comparison {
  baseline: { startedAt: string; toolVersion: string; schemaVersion: string };
  current: { startedAt: string; toolVersion: string; schemaVersion: string };
  /** Differences in settings that make the comparison less exact. */
  notes: string[];
  pages: {
    /** Pages scanned in both, matched by address path and query. */
    compared: number;
    /** Addresses of pages scanned only in the baseline. */
    onlyInBaseline: string[];
    /** Addresses of pages scanned only in the later scan. */
    onlyInCurrent: string[];
  };
  /** WCAG issues of the later scan by status, and fixed WCAG issues of the baseline; best practices are left out. */
  counts: {
    new: number;
    existing: number;
    notCompared: number;
    fixed: number;
    /** New elements in WCAG failures. */
    newFailureElements: number;
  };
  /** Every issue of the later scan, by id, with its status. */
  issues: ({ id: number } & IssueBaseline)[];
  /** Issues of the baseline no longer reported on the pages both scans covered. */
  fixed: FixedIssue[];
}

/** What automation found for one criterion that a standard includes. */
export interface StandardCriterion {
  /** WCAG success criterion number. */
  id: string;
  /** The standard's own number for it, such as "9.1.1.1" in EN 301 549. */
  clause?: string;
  /** The criterion name in the WCAG version the standard references. */
  name: string;
  level: WcagLevel;
  status: CriterionStatus;
  failures: number;
  needsReview: number;
}

/**
 * A standard or law selected through the profiles, with the WCAG results for
 * the criteria it includes and its requirements outside WCAG. A copy of its
 * entry in data/standards.json, so reports can be written again without it.
 */
export interface StandardResult {
  id: string;
  name: string;
  shortName: string;
  kind: 'standard' | 'law';
  jurisdiction: Jurisdiction;
  status: 'draft' | 'reviewed';
  lastReviewed: string;
  sources: Source[];
  scope: string;
  dates: StandardDate[];
  wcag: StandardWcag;
  criteria: StandardCriterion[];
  /** The number of its criteria with each status. */
  counts: Record<CriterionStatus, number>;
  /** Requirements outside WCAG, checked by hand (the accessibility statement check helps with some). */
  requirements: Requirement[];
}

/**
 * The accessibility statement of the site (SCANNER.md section 6): where it
 * is linked from, and the items found on it. Never a pass: every item still
 * needs checking by hand.
 */
export interface StatementResult {
  /** A selected standard or law asks for an accessibility statement. */
  required: boolean;
  /** Scanned pages that look like an accessibility statement. */
  pages: number[];
  /** Links to a statement found on scanned pages, with the pages they are on. */
  links: { href: string; name: string; pages: number[] }[];
  /** A statement link is on the home page; null when the home page was not scanned. */
  linkedFromHome: boolean | null;
  /** Scanned pages without a link to a statement (statement pages themselves left out). */
  pagesWithoutLink: number[];
  /** The statement page analysed: the first statement page in the sample. */
  page?: number;
  /** What was found on it. */
  facts?: StatementFacts;
  /** Days from the review date, or the preparation date, to the scan. */
  ageDays?: number;
  /** Findings in plain language, for the reports. */
  notes: string[];
}

export interface ScanResults {
  schemaVersion: typeof RESULTS_SCHEMA_VERSION;
  /**
   * "@acessivo/scanner", or the tool that wrote the results with the
   * scanner's model, such as the Acessivo Audit extension, which also gives
   * the scanner version it used as scannerVersion.
   */
  tool: {
    name: string;
    version: string;
    homepage: string;
    repository: string;
    scannerVersion?: string;
  };
  engines: EngineInfo[];
  /** userAgent is the desktop user agent; each state's is in settings.states. */
  browser: BrowserInfo;
  settings: ScanSettings;
  /** How the pages were found and chosen. */
  discovery: DiscoveryInfo;
  /** The cookie banner found in each state, and how it was dealt with. */
  consent: ConsentRecord[];
  startedAt: string;
  finishedAt: string;
  disclaimer: string;
  pages: PageResult[];
  issues: Issue[];
  criteria: CriterionResult[];
  /** The standards and laws of the selected profiles, in the order of data/standards.json. */
  standards: StandardResult[];
  /** The accessibility statement: always looked for; checked in detail when a standard asks for one. */
  statement: StatementResult;
  summary: Summary;
  /** Set when the scan was compared with an earlier one (--baseline). */
  comparison?: Comparison;
}
