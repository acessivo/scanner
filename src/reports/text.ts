import type { WcagRole } from '../data/standards.js';
import { criterion, criterionName } from '../data/wcag.js';
import type {
  Comparison,
  ConsentRecord,
  FixedIssue,
  IssueBaseline,
  CoveredMarker,
  CriterionStatus,
  FocusOrder,
  Impact,
  Issue,
  PageResult,
  PageStateResult,
  ScanResults,
  StandardResult,
  StateInfo,
  ScannerStateName,
  StateName,
} from '../model/types.js';
import { isInBrowserState } from '../model/types.js';

/** Shared wording for every report format, so they say the same thing. */

export const STATUS_LABELS: Record<CriterionStatus, string> = {
  fail: 'Failures found',
  'needs-review': 'Needs review',
  'no-failures-found': 'No failures found by automation (still needs manual testing)',
  'not-tested': 'Not tested by automation',
  'satisfied-by-errata': 'Not tested: always satisfied under the W3C errata',
};

/** What to do about pages the site blocked (SCANNER.md section 5). */
export const BLOCKED_ADVICE =
  'They were not audited. Ask the site owner to allow the AcessivoScanner user agent, or, for a site you own or may test, try --headed or --browser-channel chrome.';

/** What pages behind a gate mean (SCANNER.md section 5). */
export const GATED_ADVICE =
  'They were not audited: the scanner never answers or bypasses age gates, paywalls or sign-in walls.';

/** What pages covered by a pop-up mean. */
export const COVERED_ADVICE =
  'They were audited with the pop-up showing, so read their results with that in mind. To audit what is behind a pop-up, name its close control with --dismiss.';

/** "a pop-up ("Join our newsletter") covered 80 percent of the screen". */
export function coveredText(c: CoveredMarker): string {
  const name = c.label ? `a pop-up ("${c.label}")` : 'a pop-up';
  return c.modal
    ? `${name} held focus as a modal dialog, covering ${String(c.share)} percent of the screen`
    : `${name} covered ${String(c.share)} percent of the screen`;
}

export const STATE_LABELS: Record<ScannerStateName, string> = {
  desktop: 'Desktop',
  mobile: 'Mobile',
  dark: 'Dark colour scheme',
  'reduced-motion': 'Reduced motion',
  'forced-colors': 'Forced colours',
};

/**
 * "Desktop", "Dark colour scheme"; for checks run in a person's browser,
 * "In the browser" or "In the browser, menu expanded".
 */
export function stateLabel(state: StateName): string {
  if (isInBrowserState(state)) {
    const rest = state.slice('in-browser'.length + 1).replace(/-/g, ' ');
    return rest ? `In the browser, ${rest}` : 'In the browser';
  }
  return STATE_LABELS[state];
}

/** "desktop and mobile", "desktop, mobile and dark colour scheme". */
export function statesText(states: StateName[]): string {
  const names = states.map((s) => stateLabel(s).toLowerCase());
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1] ?? ''}`;
}

/**
 * Where an issue was found, for the reports: undefined when the page was
 * scanned in one state only, "every state scanned" when it was found in all
 * of them, otherwise the states it was found in.
 */
export function foundInText(issue: Issue, results: ScanResults): string | undefined {
  const numbers = issue.pages ?? [issue.page];
  const scanned = new Set(
    results.pages
      .filter((p) => numbers.includes(p.number))
      .flatMap((p) => p.states.filter((s) => s.status === 'scanned').map((s) => s.state)),
  );
  if (scanned.size <= 1) return undefined;
  if ([...scanned].every((s) => issue.states.includes(s))) return 'every state scanned';
  return statesText(issue.states);
}

/** "page 3", "pages 1, 3 and 5". */
export function pagesText(numbers: number[]): string {
  const n = numbers.map(String);
  if (n.length <= 1) return `page ${n.join('')}`;
  return `pages ${n.slice(0, -1).join(', ')} and ${n[n.length - 1] ?? ''}`;
}

/** What the site-wide issues are, for the reports. */
export const SITE_WIDE_INTRO =
  'Elements reported on more than one page (the same selector and HTML), such as a header logo or a footer link, are grouped here once, with the pages they are on. Fixing the shared template fixes them on every page.';

/** How an issue compares with the baseline, as one sentence. */
export function baselineText(b: IssueBaseline): string {
  if (b.status === 'new') return 'New since the baseline scan';
  if (b.status === 'not-compared') {
    return 'Not compared: only on pages the baseline scan did not cover';
  }
  return b.newElements > 0
    ? `Found in the baseline scan, with ${plural(b.newElements, 'new element')}`
    : 'Found in the baseline scan';
}

/** Facts about the comparison with a baseline, for the reports. */
export function comparisonFacts(c: Comparison): [string, string][] {
  const facts: [string, string][] = [
    ['Baseline scan', `${utc(c.baseline.startedAt)}, Acessivo Scanner ${c.baseline.toolVersion}`],
    ['Pages compared', `${String(c.pages.compared)} scanned in both`],
    ['New issues', String(c.counts.new)],
    [
      'Issues found before',
      `${String(c.counts.existing)}${c.counts.newFailureElements > 0 ? `; failures have ${plural(c.counts.newFailureElements, 'new element')} in all` : ''}`,
    ],
    ['Fixed issues', String(c.counts.fixed)],
  ];
  if (c.counts.notCompared > 0) {
    facts.push([
      'Issues not compared',
      `${String(c.counts.notCompared)}, on pages only in this scan`,
    ]);
  }
  if (c.pages.onlyInBaseline.length > 0) {
    facts.push(['Pages only in the baseline scan', String(c.pages.onlyInBaseline.length)]);
  }
  if (c.pages.onlyInCurrent.length > 0) {
    facts.push(['Pages only in this scan', String(c.pages.onlyInCurrent.length)]);
  }
  for (const note of c.notes) facts.push(['Note', note]);
  return facts;
}

/** A fixed issue, as one line. */
export function fixedText(f: FixedIssue): string {
  const pages =
    f.pageUrls.length === 1 ? (f.pageUrls[0] ?? '') : `${String(f.pageUrls.length)} pages`;
  return `${outcomeLabel(f.outcome)}: ${f.help} (${f.engine} ${f.ruleId}${f.criteria.length > 0 ? `, ${f.criteria.join(', ')}` : ', best practice'}), ${plural(f.elements, 'element')} on ${pages}`;
}

/** The browser, as one line: "Chromium 161.0.8219.4, new headless mode". */
export function browserText(results: ScanResults): string {
  const b = results.browser;
  return `${b.name} ${b.version}, ${b.headless ? 'new headless mode' : 'visible window (headed)'}, ${b.channel} channel`;
}

/** Facts about the browser set-up shared by every state, for the reports. */
/** The browser plugins, as one sentence. */
export function pluginsText(results: ScanResults): string {
  const b = results.browser;
  const list = b.plugins.map((p) => `${p.name} ${p.version}`).join(', ');
  return b.stealth
    ? `${list}. Stealth (--stealth) removed signs of automation, without its user agent and language changes, so the user agent and languages above are the ones pages saw.`
    : list;
}

export function environmentFacts(results: ScanResults): [string, string][] {
  const s = results.settings;
  return [
    ['Locale', `${s.locale} (browser languages, Accept-Language header and formatting)`],
    ['Time zone', s.timezone],
    ...(results.browser.channel === 'custom'
      ? ([
          ['Browser launcher', 'Started by the program that ran the scanner (a custom launcher).'],
        ] as [string, string][])
      : []),
    ...(results.browser.plugins.length > 0
      ? ([['Browser plugins', pluginsText(results)]] as [string, string][])
      : []),
    [
      'Scrolling',
      s.scroll
        ? 'Each page was scrolled to the end and back after loading, to load lazy content.'
        : 'Off (--no-scroll): lazy content below the first screen may be missing.',
    ],
  ];
}

const CONSENT_MODE_TEXT = {
  reject: 'Answered as a visitor who declines would (--consent reject).',
  accept:
    'Accepted on behalf of the person running the scan (--consent accept), so content that needs consent was loaded.',
  hide: 'Hidden without being answered (--consent hide). Pages were checked with the banner removed, which only approximates what visitors get.',
  leave:
    'Left in place on every page (--consent leave). The banner was audited once per state and left out of the page audits.',
} as const;

const DISMISSED_TEXT: Record<ConsentRecord['dismissedBy'], string> = {
  keyboard: 'answered with the keyboard',
  click: 'answered with a click, after focusing the choice and pressing Enter did not work',
  function: "answered through the platform's own function",
  hidden: 'hidden without being answered',
  left: 'left in place',
  none: 'not touched',
};

/** What happened with the cookie banner in one state, as one sentence. */
export function consentRecordText(c: ConsentRecord): string {
  if (!c.found) return `No cookie banner found on page ${String(c.page)}.`;
  const who = c.platform
    ? `${c.platform} banner`
    : `Cookie banner found by its look${c.tcf ? ' (the page has the IAB TCF API)' : ''}`;
  const parts = [`${who} on page ${String(c.page)} (${c.selector ?? 'unknown element'})`];
  parts.push(`${DISMISSED_TEXT[c.dismissedBy]}${c.control ? ` ("${c.control}")` : ''}`);
  if (c.tabStops !== undefined) {
    parts.push(
      c.tabStops === null
        ? 'not reached with the Tab key'
        : `reached with ${plural(c.tabStops, 'press', 'presses')} of Tab`,
    );
  }
  if (c.modal) parts.push('it covers or blocks the page');
  return `${parts.join('; ')}.${c.note ? ` Note: ${c.note}.` : ''}`;
}

/** The cookie banner facts for the "Method and environment" section. */
export function consentFacts(results: ScanResults): [string, string][] {
  const { consent } = results.settings;
  const facts: [string, string][] = [['Cookie banners', CONSENT_MODE_TEXT[consent.mode]]];
  if (consent.selector) facts.push(['Banner control given', consent.selector]);
  for (const c of results.consent) {
    facts.push([`Cookie banner, ${stateLabel(c.state).toLowerCase()}`, consentRecordText(c)]);
    for (const p of c.popups) {
      facts.push([
        `Pop-up, ${stateLabel(c.state).toLowerCase()}`,
        `${p.selector}: ${p.closedBy === 'still open' ? 'could not be closed' : `closed with ${p.closedBy === 'keyboard' ? 'the keyboard' : 'a click'}`}.`,
      ]);
    }
  }
  return facts;
}

/** "Cookie banner" or "Pop-up", for issues that are not in the page itself. */
export function componentLabel(component: 'consent banner' | 'pop-up'): string {
  return component === 'consent banner' ? 'Cookie banner (audited once per state)' : 'Pop-up';
}

/** How the browser was set up for a state, as one sentence fragment. */
export function stateSetup(state: StateInfo): string {
  const parts = [
    state.device
      ? `${state.device} phone`
      : isInBrowserState(state.name)
        ? 'browser window'
        : 'desktop window',
    `${String(state.viewport.width)} by ${String(state.viewport.height)} CSS pixels`,
  ];
  if (
    state.screen.width !== state.viewport.width ||
    state.screen.height !== state.viewport.height
  ) {
    parts.push(`screen ${String(state.screen.width)} by ${String(state.screen.height)}`);
  }
  if (state.deviceScaleFactor !== 1) {
    parts.push(`device scale factor ${String(state.deviceScaleFactor)}`);
  }
  if (state.hasTouch) parts.push('touch');
  parts.push(`${state.colorScheme} colour scheme`);
  if (state.reducedMotion === 'reduce') parts.push('reduced motion');
  if (state.forcedColors === 'active') parts.push('forced colours');
  if (state.zoom !== undefined && state.zoom !== 100)
    parts.push(`zoom ${String(state.zoom)} percent`);
  if (state.signedIn) parts.push('signed in');
  if (state.label) parts.push(`set up: ${state.label}`);
  return parts.join(', ');
}

/** The result of a page in one state, for the pages list. */
export function stateResultText(r: PageStateResult): string {
  if (r.status === 'blocked') return `blocked: ${r.error ?? 'unknown reason'}`;
  if (r.status === 'gated') return `behind a gate: ${r.error ?? 'unknown reason'}`;
  if (r.status === 'failed') return `could not be scanned: ${r.error ?? 'unknown error'}`;
  const counts = `${plural(r.failures, 'failure')}, ${String(r.needsReview)} needing review`;
  const parts = [counts];
  if (r.covered) parts.push(`covered by a pop-up: ${coveredText(r.covered)}`);
  if (r.focusOrder) parts.push(focusOrderText(r.focusOrder));
  return parts.join('; ');
}

/** "focus order: 12 stops, through the whole page". */
export function focusOrderText(f: FocusOrder): string {
  const how = f.trapped
    ? 'focus was trapped'
    : f.complete
      ? 'through the whole page'
      : (f.note ?? 'the walk stopped early');
  return `focus order: ${plural(f.stops, 'stop')}, ${how.replace(/\.$/, '')}`;
}

/** The result of a page that was not audited in any state, or undefined. */
export function pageNotAuditedText(page: PageResult): string | undefined {
  if (page.status === 'failed') return `could not be scanned: ${page.error ?? 'unknown error'}`;
  if (page.status === 'blocked') return `blocked: ${page.error ?? 'unknown reason'}`;
  if (page.status === 'gated') return `behind a gate: ${page.error ?? 'unknown reason'}`;
  return undefined;
}

export function impactLabel(impact: Impact | null): string {
  return impact ?? 'unknown';
}

export function outcomeLabel(outcome: 'fail' | 'needs-review'): string {
  return outcome === 'fail' ? 'Fail' : 'Needs review';
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return `${String(n)} ${n === 1 ? one : many}`;
}

export function scopeLabel(results: ScanResults): string {
  const wcag = `WCAG ${results.settings.wcagVersion} level ${results.settings.level}`;
  const { standards } = results;
  return standards.length === 0
    ? wcag
    : `${wcag}, with ${standards.map((s) => s.shortName).join(', ')}`;
}

/** How a standard uses WCAG, in a few words. */
export const ROLE_LABELS: Record<WcagRole, string> = {
  conformance: 'conformance target',
  presumption: 'presumption of conformity',
  'practical-target': 'practical target only, not a conformance target',
};

/** "1.1.1 Non-text Content (level A)". */
export function criterionLabel(id: string, results: ScanResults): string {
  const c = criterion(id);
  return c ? `${id} ${criterionName(c, results.settings.wcagVersion)} (level ${c.level})` : id;
}

/** The host of the first page, for titles. */
export function siteLabel(results: ScanResults): string {
  const first = results.pages[0]?.url;
  if (!first) return 'no pages';
  try {
    return new URL(first).host;
  } catch {
    return first;
  }
}

/**
 * "Generated by Acessivo Scanner 1.0.0"; for results another tool wrote
 * with the scanner's model, "Generated by Acessivo Audit 0.3.0 with
 * Acessivo Scanner 1.0.0".
 */
export function footerText(results: ScanResults): string {
  const { name, version, scannerVersion } = results.tool;
  if (name === '@acessivo/scanner') return `Generated by Acessivo Scanner ${version}`;
  const scanner = scannerVersion ? ` with Acessivo Scanner ${scannerVersion}` : '';
  return `Generated by ${name} ${version}${scanner}`;
}

/** A UTC timestamp as "2026-12-22 17:44:05 UTC". */
export function utc(iso: string): string {
  return `${iso
    .replace('T', ' ')
    .replace(/\.\d+Z$/, '')
    .replace(/Z$/, '')} UTC`;
}

/** Why a page is in the sample, as one sentence fragment. */
export function reasonsText(page: PageResult): string {
  const text = page.reasons.join('; ');
  return text === '' ? 'given' : text.charAt(0).toUpperCase() + text.slice(1);
}

export interface Fact {
  label: string;
  text?: string;
  /** Shown as a list of links. */
  urls?: string[];
}

/** How the pages were found and chosen, for the reports. */
export function discoveryFacts(results: ScanResults): Fact[] {
  const d = results.discovery;
  const facts: Fact[] = [
    {
      label: 'How pages were found',
      text:
        d.mode === 'crawl'
          ? `Links followed from the start pages, up to ${plural(d.depth, 'link')} deep, plus the sitemaps read; then a sample chosen following W3C WCAG-EM.`
          : d.mode === 'in-browser'
            ? 'Pages opened by a person in their own browser; no links followed.'
            : 'Only the pages given; no links followed.',
    },
    { label: d.mode === 'crawl' ? 'Start pages' : 'Pages given', urls: d.startUrls },
  ];
  if (d.mode === 'crawl') {
    facts.push(
      {
        label: 'Pages found',
        text: `${String(d.pagesFound)}, after reading ${plural(d.pagesFetched, 'page')} for links`,
      },
      { label: 'Page limit', text: String(d.maxPages) },
      {
        label: 'Sitemaps read',
        ...(d.sitemaps.length > 0 ? { urls: d.sitemaps } : { text: 'None' }),
      },
    );
  }
  facts.push({
    label: 'robots.txt',
    text:
      d.robots === 'respected'
        ? 'Followed: pages it disallows for the scanner were not visited.'
        : 'Ignored, at the request of the person running the scan.',
  });
  if (d.include.length > 0) facts.push({ label: 'Included', text: d.include.join(', ') });
  if (d.exclude.length > 0) facts.push({ label: 'Excluded', text: d.exclude.join(', ') });
  if (d.mode === 'crawl') {
    facts.push({
      label: 'Sample seed',
      text: `${String(d.seed)} (give --seed ${String(d.seed)} to choose the same random pages again)`,
    });
  }
  return facts;
}

export function templateText(t: ScanResults['discovery']['templates'][number]): string {
  return `${t.label}: ${plural(t.pages, 'page')} found, ${t.sampled === undefined ? 'none in the sample' : 'one in the sample'}`;
}

/** The introduction to the standards and laws section of the reports. */
export const STANDARDS_INTRO =
  'The standards and laws of the profiles chosen, with the WCAG success criteria each one ' +
  'includes and what automation found for them, and the requirements outside WCAG that ' +
  'need checking by hand. Automation cannot show that a site complies with any of them. ' +
  'Not legal advice: check the sources, and the law that applies to the site.';

/** "Standard, EU" or "Law, UK". */
export function standardKindText(s: StandardResult): string {
  return `${s.kind === 'law' ? 'Law' : 'Standard'}, ${s.jurisdiction}`;
}

/** How the standard uses WCAG, as a sentence. */
export function standardWcagText(s: StandardResult, results: ScanResults): string {
  const w = s.wcag;
  const wcag = `WCAG ${w.version} level ${w.level}`;
  const count = plural(s.criteria.length, 'success criterion', 'success criteria');
  const left =
    w.excludedCriteria && w.excludedCriteria.length > 0
      ? `, leaving out ${w.excludedCriteria.join(', ')}`
      : '';
  let text: string;
  if (w.role === 'conformance') {
    const how = w.reference ? ` through ${w.reference}` : '';
    const clauses = w.clauseFormat
      ? `, numbered as clauses ${w.clauseFormat.replace('{criterion}', '1.1.1')} onwards`
      : '';
    text = `Requires ${wcag}${how}: ${count}${clauses}${left}.`;
  } else if (w.role === 'presumption') {
    const by = w.standard
      ? (results.standards.find((r) => r.id === w.standard)?.shortName ?? w.standard)
      : 'the cited standard';
    text = `Content that meets ${by} is presumed to conform: ${wcag}, ${count}${left}.`;
  } else {
    text = `Sets no technical standard that can be tested. ${wcag} (${count}) is shown as the practical target, not a conformance target.`;
  }
  if (w.recommended) {
    text += ` WCAG ${w.recommended.version} level ${w.recommended.level} is recommended.`;
  }
  return text;
}

/** What automation found for the standard's criteria, as a sentence. */
export function standardCountsText(s: StandardResult): string {
  const c = s.counts;
  return `${String(c.fail)} with failures, ${String(c['needs-review'])} needing review, ${String(c['no-failures-found'])} with no failures found by automation, ${String(c['not-tested'] + c['satisfied-by-errata'])} not tested by automation.`;
}

/** "9.1.1.1 (1.1.1) Non-text Content" or "1.1.1 Non-text Content". */
export function standardCriterionLabel(c: StandardResult['criteria'][number]): string {
  return c.clause ? `${c.clause} (WCAG ${c.id}) ${c.name}` : `${c.id} ${c.name}`;
}

/** A requirement outside WCAG, in one line: its title and when it applies. */
export function requirementText(r: StandardResult['requirements'][number]): string {
  const id = /^[\dA-Z]/.test(r.id) ? `${r.id} ` : '';
  const when = r.applies === 'always' ? 'Always applies.' : r.condition;
  return `${id}${r.title}: ${when}${when.endsWith('.') ? '' : '.'}`;
}

const COMPLIANCE_LABELS = {
  fully: 'fully compliant',
  partially: 'partially compliant',
  not: 'not compliant',
};

/** The accessibility statement findings, as label and text pairs. */
export function statementFacts(results: ScanResults): [string, string][] {
  const st = results.statement;
  const out: [string, string][] = [];
  const asking = results.standards
    .filter((s) => s.requirements.some((r) => r.automated === 'accessibility-statement'))
    .map((s) => s.shortName);
  if (asking.length > 0) out.push(['Asked for by', asking.join(', ')]);
  const page = st.page === undefined ? undefined : results.pages.find((p) => p.number === st.page);
  out.push([
    'Statement page',
    page
      ? `page ${String(page.number)}, ${page.url}`
      : st.links.length > 0
        ? 'linked, but not in the sample'
        : 'not found',
  ]);
  if (st.links.length > 0) {
    out.push([
      'Links to it',
      st.links.map((l) => `${l.href}, on ${plural(l.pages.length, 'page')}`).join('; '),
    ]);
  }
  out.push([
    'Linked from the home page',
    st.linkedFromHome === null ? 'the home page was not scanned' : st.linkedFromHome ? 'yes' : 'no',
  ]);
  if (st.links.length > 0) {
    out.push([
      'Scanned pages without a link to it',
      st.pagesWithoutLink.length === 0 ? 'none' : pagesText(st.pagesWithoutLink),
    ]);
  }
  const f = st.facts;
  if (f) {
    out.push(['Compliance status', f.compliance ? COMPLIANCE_LABELS[f.compliance] : 'not found']);
    out.push(['WCAG version named', f.wcagVersion ?? 'none found']);
    out.push(['Prepared', f.prepared ?? 'no date found']);
    out.push(['Last reviewed', f.reviewed ?? 'no date found']);
    out.push(['Contacts to report problems', f.contacts > 0 ? String(f.contacts) : 'none found']);
  }
  return out;
}

/** What the scanner found for a requirement it helps with, or undefined. */
export function requirementFinding(
  r: StandardResult['requirements'][number],
  results: ScanResults,
): string | undefined {
  if (r.automated !== 'accessibility-statement') return undefined;
  const st = results.statement;
  const f = st.facts;
  const has = (item: keyof NonNullable<typeof f>['items']): string =>
    f?.items[item] ? `wording found ("${f.items[item] ?? ''}")` : 'wording not found';
  if (r.id === 'statement-published') {
    if (st.page !== undefined) {
      return `A statement page is in the sample (page ${String(st.page)})${st.linkedFromHome === false ? ', but the home page does not link to it' : st.linkedFromHome ? ', linked from the home page' : ''}.`;
    }
    return st.links.length > 0
      ? 'A link to a statement was found, but the page is not in the sample.'
      : 'No statement page or link to one was found.';
  }
  if (!f) return 'Not checked: no statement page in the sample.';
  switch (r.id) {
    case 'statement-compliance-status':
      return `Compliance status: ${f.compliance ? COMPLIANCE_LABELS[f.compliance] : 'not found'}; standard: ${has('standard')}${f.wcagVersion ? `, WCAG ${f.wcagVersion}` : ''}.`;
    case 'statement-non-accessible-content':
      return `Non-accessible content: ${has('nonAccessible')}.`;
    case 'statement-preparation':
      return `Prepared: ${f.prepared ?? 'no date found'}; last reviewed: ${f.reviewed ?? 'no date found'}; method: ${has('method')}.`;
    case 'statement-feedback':
      return `Feedback: ${has('feedback')}; ${plural(f.contacts, 'email address, phone number or contact link', 'email addresses, phone numbers or contact links')}.`;
    case 'statement-enforcement':
      return `Enforcement procedure: ${has('enforcement')}.`;
    default:
      return undefined;
  }
}

export const STATEMENT_INTRO =
  'What the scanner found about the accessibility statement. Wording found is not a pass: read the statement and check each item by hand.';
