import { randomInt } from 'node:crypto';
import { chromium } from 'playwright';
import type { Browser, BrowserContext } from 'playwright';

import { axeRule, selectAxeRules } from './data/axe-rules.js';
import { DEFAULT_PROFILE, selectProfiles } from './data/profiles.js';
import type { ProfileSelection } from './data/profiles.js';
import { isWcagLevel, isWcagVersion } from './data/wcag.js';
import type { WcagLevel, WcagVersion } from './data/wcag.js';
import { AXE_ENGINE, axeVersion, placeIssues } from './engines/axe.js';
import { IBM_ENGINE, ibmVersion } from './engines/ibm.js';
import type { PageIssue } from './engines/axe.js';
import { CONSENT_MODES, consentData } from './browser/consent.js';
import { OWN_ENGINE, OWN_RULES, ownRule } from './checks/rules.js';
import { checkPluginNames, withPlugins } from './browser/plugins.js';
import type { PageFacts } from './checks/content.js';
import { siteChecks } from './checks/site.js';
import { criteriaInScope } from './data/wcag.js';
import type { PluginInfo } from './browser/plugins.js';
import { errorMessage, FirstPageGate, scanPageInState } from './page-scan.js';
import type { PageScanEnv, StateSession } from './page-scan.js';
import {
  contextOptions,
  DEFAULT_STATES,
  desktopUserAgent,
  mobileUserAgent,
  stateInfo,
  statesToScan,
} from './browser/states.js';
import { discover } from './discovery/discover.js';
import type { Discovery, DiscoveryInfo, SkippedUrl } from './discovery/discover.js';
import { politeStarter } from './discovery/fetch.js';
import type { SampledPage } from './discovery/sample.js';
import { ScanError, UsageError } from './errors.js';
import { DISCLAIMER } from './model/disclaimer.js';
import { compare, withComparison } from './model/compare.js';
import type { ComparableResults } from './model/compare.js';
import { groupSiteWide } from './model/group.js';
import { mergeStates } from './model/merge.js';
import { standardsResults } from './model/standards.js';
import { statementResult } from './model/statement.js';
import { criteriaResults, orderIssues, summarize } from './model/summary.js';
import { ENGINE_NAMES, RESULTS_SCHEMA_VERSION } from './model/types.js';
import type {
  EngineName,
  ConsentMode,
  ConsentRecord,
  Issue,
  PageResult,
  PageStateResult,
  ScanResults,
  ScanSettings,
  StateInfo,
  StateName,
  Viewport,
} from './model/types.js';
import { version } from './version.js';

export const HOMEPAGE = 'https://acessivo.com';
export const REPOSITORY = 'https://github.com/acessivo/scanner';

export interface ScanOptions {
  /**
   * Start pages, as absolute http or https URLs. They are always scanned;
   * with a depth above 0, links are followed from them to find more pages.
   */
  urls: string[];
  /** Link depth to follow from the start pages. 0 scans only the given URLs. Default 3. */
  depth?: number;
  /** Most pages to scan, the given URLs included. Default 25; above 500 needs allowManyPages. */
  maxPages?: number;
  /** Allows maxPages above 500. */
  allowManyPages?: boolean;
  /**
   * URL patterns to scan; "*" matches anything. Patterns starting with "/"
   * match paths on the start sites; others match whole URLs, and can name
   * other sites. Default: every page on the start sites.
   */
  include?: string[];
  /** URL patterns never to scan, in the same form as include. */
  exclude?: string[];
  /** Sitemaps to read, besides the ones robots.txt lists (or /sitemap.xml). */
  sitemaps?: string[];
  /** Follow robots.txt. Default true; turn it off only for sites you own or may test. */
  respectRobots?: boolean;
  /** Seed for the random part of the sample, to repeat a sample. Default: random. */
  seed?: number;
  /** Folder for evidence files (screenshots). It should exist and be empty. */
  outDir: string;
  /**
   * Profiles (SCANNER.md section 4), such as ["uk-public-sector", "eu-eaa"]:
   * the standards and laws to report on. The scan runs at the highest WCAG
   * version and level among the profiles and wcagVersion and level. Default
   * ["wcag22-aa"] when neither wcagVersion nor level is given, otherwise none.
   */
  profiles?: string[];
  /** WCAG version; with profiles, the scan runs at this version or a later one they need. */
  wcagVersion?: WcagVersion;
  /** WCAG level; with profiles, the scan runs at this level or a higher one they need. */
  level?: WcagLevel;
  /** Also run best-practice rules, reported apart from WCAG results. Default false. */
  bestPractices?: boolean;
  /**
   * The desktop viewport, also used by the dark, reduced motion and forced
   * colours states. Default 1366 by 768.
   */
  viewport?: Viewport;
  /**
   * BCP 47 language tag for the browser's languages, Accept-Language and
   * Intl formatting, for example "pt-PT". Default "en-GB".
   */
  locale?: string;
  /** IANA time zone for the browser, for example "Europe/Lisbon". Default: the system's. */
  timezone?: string;
  /**
   * Browser to use: "chromium" (the build Playwright installs, default),
   * or an installed "chrome" or "msedge".
   */
  browserChannel?: string;
  /**
   * Rule engines: "axe" (axe-core, always on) and "ibm" (IBM Equal Access
   * Accessibility Checker). Default ["axe"].
   */
  engines?: string[];
  /** Run the browser in a visible window instead of headless. Default false. */
  headed?: boolean;
  /**
   * Load playwright-extra with puppeteer-extra-plugin-stealth, both optional
   * peer dependencies, to remove the remaining signs of automation. Only for
   * sites you own or may test whose bot protection blocks the scanner. The
   * scanner keeps its own user agent (with its name) and languages.
   */
  stealth?: boolean;
  /**
   * Other playwright-extra plugins to load, by package name. Plugins that
   * solve CAPTCHAs are refused.
   */
  browserPlugins?: string[];
  /**
   * Starts the browser instead of the scanner, for example a remote browser
   * or your own playwright-extra set-up. The scanner closes it at the end.
   * Cannot be combined with browserChannel, headed, stealth or browserPlugins.
   */
  launch?: () => Promise<Browser>;
  /** Scroll through each page after it loads, to load lazy content. Default true. */
  scroll?: boolean;
  /**
   * Cookie banners: "reject" (default) answers as a visitor who declines,
   * "accept" accepts all, "hide" removes the banner without answering, and
   * "leave" audits every page with it showing. The banner itself is audited
   * once per state, on the first page.
   */
  consent?: ConsentMode;
  /** The control to activate to answer the banner, for banners the scanner does not know. */
  consentSelector?: string;
  /** Close controls of other pop-ups (newsletter, survey) to close after auditing them. */
  dismiss?: string[];
  /**
   * Extra states to scan each page in, besides desktop: "mobile" (an Android
   * phone), "dark" (dark colour scheme), "reduced-motion" and
   * "forced-colors". Default ["mobile"]; [] scans desktop only.
   */
  states?: string[];
  /**
   * Replaces the user agent in every state. By default the scanner adds its
   * name to Chromium's, or to the emulated phone's in the mobile state.
   */
  userAgent?: string;
  /** Time limit to load each page. Default 30 seconds. */
  timeoutMs?: number;
  /** Time to wait after a page has loaded, for scripts to finish. Default 500 milliseconds. */
  waitAfterLoadMs?: number;
  /** Minimum time between starting two page loads. Default 1 second. */
  delayMs?: number;
  /** Pages scanned at the same time. Default 2. */
  concurrency?: number;
  /** Screenshots: page and element screenshots, on by default. */
  screenshots?: boolean;
  /** Element screenshots per issue. Default 10. */
  maxScreenshotsPerIssue?: number;
  /**
   * Called for every request the browser makes; return false to block it.
   * Lets a service built on the scanner block, for example, private addresses.
   */
  requestFilter?: (url: string) => boolean;
  /**
   * Results of an earlier scan of the same site (a parsed results.json), to
   * mark each issue as new or existing and list the fixed ones.
   */
  baseline?: ComparableResults;
  /** Called once the pages to scan are chosen, before scanning them. */
  onSample?: (pages: SampledPage[], discovery: DiscoveryInfo) => void;
  /** Called after each page fetched while finding pages. */
  onDiscovery?: (fetched: number, found: number) => void;
  /** Called with plain lines about what was read, skipped and why, for a log. */
  log?: (line: string) => void;
  /** Called after each page. */
  onPage?: (page: PageResult, total: number) => void;
}

export const DEFAULTS = {
  depth: 3,
  maxPages: 25,
  wcagVersion: '2.2',
  level: 'AA',
  bestPractices: false,
  viewport: { width: 1366, height: 768 },
  locale: 'en-GB',
  browserChannel: 'chromium',
  timeoutMs: 30_000,
  waitAfterLoadMs: 500,
  delayMs: 1_000,
  concurrency: 2,
  maxScreenshotsPerIssue: 10,
  engines: ['axe'],
} as const;

/** Browsers the scanner can run (SCANNER.md section 5, "Browser fidelity"). */
export const BROWSER_CHANNELS = ['chromium', 'chrome', 'msedge'] as const;

/** The system time zone. */
export function systemTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/** maxPages above this needs allowManyPages (SCANNER.md section 11). */
export const PAGE_CAP = 500;
export const MAX_DEPTH = 20;

/** The user agent suffix that lets site owners identify the scanner. */
export function userAgentSuffix(): string {
  return `AcessivoScanner/${version} (+${REPOSITORY})`;
}

export function validateUrls(urls: string[], allowNone = false): string[] {
  if (urls.length === 0 && !allowNone) throw new UsageError('Give at least one URL to scan.');
  return urls.map((raw) => {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new UsageError(
        `Not a valid URL: ${raw}. Use an absolute URL such as https://example.com/.`,
      );
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new UsageError(`Only http and https URLs can be scanned: ${raw}`);
    }
    url.hash = '';
    return url.href;
  });
}

interface DiscoverySettings {
  depth: number;
  maxPages: number;
  include: string[];
  exclude: string[];
  sitemaps: string[];
  respectRobots: boolean;
  seed: number;
}

function discoverySettingsFrom(options: ScanOptions, urls: string[]): DiscoverySettings {
  const d: DiscoverySettings = {
    depth: options.depth ?? DEFAULTS.depth,
    maxPages: options.maxPages ?? DEFAULTS.maxPages,
    include: options.include ?? [],
    exclude: options.exclude ?? [],
    sitemaps: validateUrls(options.sitemaps ?? [], true),
    respectRobots: options.respectRobots ?? true,
    seed: options.seed ?? randomInt(0, 2 ** 32),
  };
  if (!Number.isInteger(d.depth) || d.depth < 0 || d.depth > MAX_DEPTH) {
    throw new UsageError(`The depth must be a whole number from 0 to ${String(MAX_DEPTH)}.`);
  }
  if (!Number.isInteger(d.maxPages) || d.maxPages < 1) {
    throw new UsageError('The page limit must be a whole number of at least 1.');
  }
  if (!Number.isInteger(d.seed) || d.seed < 0 || d.seed >= 2 ** 32) {
    throw new UsageError('The seed must be a whole number from 0 to 4294967295.');
  }
  const cap = options.allowManyPages ? Infinity : PAGE_CAP;
  if (d.maxPages > cap || urls.length > cap) {
    throw new UsageError(
      `Scanning more than ${String(PAGE_CAP)} pages needs an explicit option (--allow-many-pages), to keep scans polite.`,
    );
  }
  return d;
}

/** The engines to run, axe-core always first; an unknown name is a usage error. */
export function enginesFrom(names: readonly string[] | undefined): EngineName[] {
  const asked = (names ?? DEFAULTS.engines).map((n) => n.trim().toLowerCase());
  for (const n of asked) {
    if (!ENGINE_NAMES.some((e) => e === n)) {
      throw new UsageError(`Unknown engine: ${n}. Use ${ENGINE_NAMES.join(', ')}.`);
    }
  }
  if (!asked.includes('axe')) {
    throw new UsageError(
      'axe-core cannot be turned off: it is the primary engine. Use --engines axe,ibm.',
    );
  }
  return ENGINE_NAMES.filter((e) => asked.includes(e));
}

/** The profiles of the scan, and the WCAG version and level they come to. */
export function profileSelection(
  options: Pick<ScanOptions, 'profiles' | 'wcagVersion' | 'level'>,
): ProfileSelection {
  if (options.wcagVersion !== undefined && !isWcagVersion(options.wcagVersion))
    throw new UsageError(`Unknown WCAG version: ${String(options.wcagVersion)}`);
  if (options.level !== undefined && !isWcagLevel(options.level))
    throw new UsageError(`Unknown WCAG level: ${String(options.level)}`);
  const ids =
    options.profiles ??
    (options.wcagVersion === undefined && options.level === undefined ? [DEFAULT_PROFILE] : []);
  try {
    return selectProfiles(ids, {
      wcagVersion: options.wcagVersion ?? (ids.length === 0 ? DEFAULTS.wcagVersion : undefined),
      level: options.level ?? (ids.length === 0 ? DEFAULTS.level : undefined),
    });
  } catch (err) {
    throw new UsageError(err instanceof Error ? err.message : String(err));
  }
}

function settingsFrom(
  options: ScanOptions,
  userAgent: string,
  mobile: { userAgent: string },
): ScanSettings {
  const viewport = options.viewport ?? { ...DEFAULTS.viewport };
  const selection = profileSelection(options);
  const s: ScanSettings = {
    profiles: selection.profiles,
    wcagVersion: selection.wcagVersion,
    level: selection.level,
    bestPractices: options.bestPractices ?? DEFAULTS.bestPractices,
    viewport,
    userAgent,
    locale: options.locale ?? DEFAULTS.locale,
    timezone: options.timezone ?? systemTimezone(),
    scroll: options.scroll ?? true,
    engines: enginesFrom(options.engines),
    consent: {
      mode: options.consent ?? 'reject',
      ...(options.consentSelector ? { selector: options.consentSelector } : {}),
      dismiss: options.dismiss ?? [],
    },
    states: statesToScan(options.states ?? DEFAULT_STATES).map((name) =>
      stateInfo(name, { viewport, userAgent }, mobile),
    ),
    timeoutMs: options.timeoutMs ?? DEFAULTS.timeoutMs,
    waitAfterLoadMs: options.waitAfterLoadMs ?? DEFAULTS.waitAfterLoadMs,
    delayMs: options.delayMs ?? DEFAULTS.delayMs,
    concurrency: options.concurrency ?? DEFAULTS.concurrency,
    maxScreenshotsPerIssue:
      options.screenshots === false
        ? 0
        : (options.maxScreenshotsPerIssue ?? DEFAULTS.maxScreenshotsPerIssue),
  };
  if (!isWcagVersion(s.wcagVersion))
    throw new UsageError(`Unknown WCAG version: ${String(s.wcagVersion)}`);
  if (!isWcagLevel(s.level)) throw new UsageError(`Unknown WCAG level: ${String(s.level)}`);
  if (!CONSENT_MODES.includes(s.consent.mode)) {
    throw new UsageError(
      `Unknown consent mode: ${s.consent.mode}. Use ${CONSENT_MODES.join(', ')}.`,
    );
  }
  try {
    s.locale = Intl.getCanonicalLocales(s.locale)[0] ?? s.locale;
  } catch {
    throw new UsageError(
      `Not a valid language tag: ${s.locale}. Use a BCP 47 tag such as en-GB or pt-PT.`,
    );
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: s.timezone });
  } catch {
    throw new UsageError(
      `Unknown time zone: ${s.timezone}. Use an IANA time zone such as Europe/London.`,
    );
  }
  for (const [name, value, min] of [
    ['concurrency', s.concurrency, 1],
    ['timeout', s.timeoutMs, 1],
    ['delay', s.delayMs, 0],
    ['wait after load', s.waitAfterLoadMs, 0],
    ['viewport width', s.viewport.width, 1],
    ['viewport height', s.viewport.height, 1],
    ['screenshots per issue', s.maxScreenshotsPerIssue, 0],
  ] as const) {
    if (!Number.isInteger(value) || value < min) {
      throw new UsageError(`The ${name} must be a whole number of at least ${String(min)}.`);
    }
  }
  return s;
}

function browserChannel(
  options: Pick<ScanOptions, 'browserChannel'>,
): (typeof BROWSER_CHANNELS)[number] {
  const channel = options.browserChannel ?? DEFAULTS.browserChannel;
  const known = BROWSER_CHANNELS.find((c) => c === channel);
  if (!known) {
    throw new UsageError(
      `Unknown browser channel: ${channel}. Use ${BROWSER_CHANNELS.join(', ')}.`,
    );
  }
  return known;
}

const BROWSER_NAMES = { chromium: 'Chromium', chrome: 'Google Chrome', msedge: 'Microsoft Edge' };

/** Checks that a library launcher is not combined with the scanner's own browser options. */
function checkLauncherOptions(options: ScanOptions): void {
  checkPluginNames(options.browserPlugins ?? []);
  if (!options.launch) return;
  const mixed = (
    [
      ['browserChannel', options.browserChannel !== undefined],
      ['headed', options.headed === true],
      ['stealth', options.stealth === true],
      ['browserPlugins', (options.browserPlugins ?? []).length > 0],
    ] as const
  ).filter(([, set]) => set);
  if (mixed.length > 0) {
    throw new UsageError(
      `launch cannot be combined with ${mixed.map(([n]) => n).join(', ')}: set them up in your own launcher.`,
    );
  }
}

async function ownLauncher(start: () => Promise<Browser>): Promise<Browser> {
  try {
    return await start();
  } catch (err) {
    throw new ScanError(`Your browser launcher failed: ${errorMessage(err)}`);
  }
}

/**
 * Starts the full browser. With the "chromium" channel Playwright runs the
 * new headless mode of the full Chromium build, not the headless shell.
 * With stealth or plugins, the launcher is wrapped by playwright-extra.
 */
async function launch(
  channel: (typeof BROWSER_CHANNELS)[number],
  headed: boolean,
  extras: { stealth: boolean; plugins: string[] },
): Promise<{ browser: Browser; plugins: PluginInfo[] }> {
  const name = BROWSER_NAMES[channel];
  const wrapped =
    extras.stealth || extras.plugins.length > 0
      ? withPlugins(chromium, extras)
      : { launcher: chromium, plugins: [] };
  try {
    return {
      browser: await wrapped.launcher.launch({ channel, headless: !headed }),
      plugins: wrapped.plugins,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/Executable doesn't exist|install|is not found at/i.test(message)) {
      throw new ScanError(
        channel === 'chromium'
          ? 'Chromium for Playwright is not installed. Install it with: npx playwright install chromium'
          : `${name} is not installed. Install it, or run: npx playwright install ${channel}`,
      );
    }
    if (headed && /display|XServer|headed/i.test(message)) {
      throw new ScanError(
        `Could not open a browser window for --headed: ${message.split('\n')[0] ?? message}. On a server, run under Xvfb (xvfb-run).`,
      );
    }
    throw new ScanError(`Could not start ${name}: ${message.split('\n')[0] ?? message}`);
  }
}

/** The browser's own user agent, as a page sees it. */
async function browserUserAgent(browser: Browser): Promise<string> {
  const page = await browser.newPage();
  try {
    return await page.evaluate(() => navigator.userAgent);
  } finally {
    await page.close();
  }
}

interface PageScan {
  page: PageResult;
  issues: Omit<Issue, 'id'>[];
  applied: string[];
  /** What the site checks compare, from the desktop state. */
  facts?: PageFacts;
}

/** The page-level result, from the result of each state. */
export function pageFromStates(
  base: Pick<PageResult, 'number' | 'url' | 'reasons'>,
  states: PageStateResult[],
  issues: Omit<Issue, 'id'>[],
): PageResult {
  const first = states.find((s) => s.status === 'scanned');
  // Blocked comes before gated: a site that refuses the scanner says more.
  const notAudited =
    states.find((s) => s.status === 'blocked') ?? states.find((s) => s.status === 'gated');
  const wcag = issues.filter((i) => !i.bestPractice);
  return {
    ...base,
    ...(first?.finalUrl === undefined ? {} : { finalUrl: first.finalUrl }),
    ...(first?.httpStatus === undefined ? {} : { httpStatus: first.httpStatus }),
    ...(first?.title === undefined ? {} : { title: first.title }),
    status: first ? 'scanned' : (notAudited?.status ?? 'failed'),
    ...(first ? {} : { error: (notAudited ?? states[0])?.error ?? 'unknown error' }),
    states,
    failures: wcag.filter((i) => i.outcome === 'fail').length,
    needsReview: wcag.filter((i) => i.outcome === 'needs-review').length,
  };
}

/**
 * Checks the browser options (locale, time zone, channel) without starting
 * anything, so a command line can reject them before creating folders.
 */
export function checkBrowserOptions(
  options: Pick<
    ScanOptions,
    'locale' | 'timezone' | 'browserChannel' | 'browserPlugins' | 'engines'
  >,
): void {
  settingsFrom({ ...options, urls: [], outDir: '' }, '', { userAgent: '' });
  browserChannel(options);
  checkPluginNames(options.browserPlugins ?? []);
}

/** A browser context for a state, with the request filter applied to every request. */
async function contextFor(
  browser: Browser,
  state: StateInfo,
  settings: ScanSettings,
  filter: ((url: string) => boolean) | undefined,
): Promise<BrowserContext> {
  const context = await browser.newContext(contextOptions(state, settings));
  if (filter) {
    await context.route('**/*', (route) =>
      filter(route.request().url()) ? route.continue() : route.abort('blockedbyclient'),
    );
  }
  return context;
}

/** What findPages needs from the scan or from discoverPages. */
interface FindPages {
  startUrls: string[];
  found: DiscoverySettings;
  settings: Pick<ScanSettings, 'userAgent' | 'locale' | 'timeoutMs' | 'concurrency'>;
  starter: ReturnType<typeof politeStarter>;
  /** A browser context set up as the desktop state, for pages built by scripts. */
  newContext: () => Promise<BrowserContext>;
  options: Pick<ScanOptions, 'requestFilter' | 'onDiscovery' | 'log'>;
  /** For the error when no page is found: "scanned" or "listed". */
  done: string;
}

/**
 * Finds the pages and chooses the sample: the one way both scan and
 * discoverPages do it, so that with the same options and seed they choose
 * the same pages in the same order.
 */
async function findPages(f: FindPages): Promise<Discovery> {
  const { settings, starter, options } = f;
  const discovery = await discover({
    startUrls: f.startUrls,
    ...f.found,
    userAgent: settings.userAgent,
    acceptLanguage: settings.locale,
    timeoutMs: settings.timeoutMs,
    starter,
    concurrency: settings.concurrency,
    ...(options.requestFilter ? { requestFilter: options.requestFilter } : {}),
    render: async (url) => {
      await starter.waitTurn();
      const context = await f.newContext();
      try {
        const page = await context.newPage();
        await page.goto(url, { waitUntil: 'load', timeout: settings.timeoutMs });
        await page
          .waitForLoadState('networkidle', { timeout: Math.min(5_000, settings.timeoutMs) })
          .catch(() => undefined);
        return await page.content();
      } finally {
        await context.close().catch(() => undefined);
      }
    },
    ...(options.onDiscovery ? { onProgress: options.onDiscovery } : {}),
    ...(options.log ? { log: options.log } : {}),
  });
  if (discovery.pages.length === 0) {
    throw new ScanError(
      f.found.respectRobots
        ? `No page can be ${f.done}: robots.txt disallows every page given. For a site you own or may test, use --ignore-robots.`
        : `No page can be ${f.done}.`,
    );
  }
  return discovery;
}

/** Options of discoverPages: the discovery and browser options of scan. */
export type DiscoverPagesOptions = Pick<
  ScanOptions,
  | 'urls'
  | 'depth'
  | 'maxPages'
  | 'allowManyPages'
  | 'include'
  | 'exclude'
  | 'sitemaps'
  | 'respectRobots'
  | 'seed'
  | 'viewport'
  | 'locale'
  | 'timezone'
  | 'browserChannel'
  | 'launch'
  | 'userAgent'
  | 'timeoutMs'
  | 'delayMs'
  | 'concurrency'
  | 'requestFilter'
  | 'onDiscovery'
  | 'log'
>;

/** The pages a scan with the same options would choose, and how they were found. */
export interface DiscoveredPages {
  /** The pages in the order a scan scans them, with the reasons each was chosen. */
  pages: SampledPage[];
  /** The discovery object of the results, as a scan would record it. */
  discovery: DiscoveryInfo;
  /**
   * Start pages that could not be read while following links. They are
   * still listed, as a scan would try them and report them as failed.
   */
  unreachable: SkippedUrl[];
}

/**
 * Finds pages and chooses the sample exactly as scan does, without scanning
 * them: with the same options and seed, scan scans these pages in this
 * order. Starts the browser only to read its user agent (not needed when
 * userAgent is given) and to read pages whose links are added by scripts.
 * Throws a ScanError when no page can be found, for example when robots.txt
 * disallows every page given.
 */
export async function discoverPages(options: DiscoverPagesOptions): Promise<DiscoveredPages> {
  const startUrls = validateUrls(options.urls);
  const scanLike: ScanOptions = { ...options, outDir: '', states: [] };
  settingsFrom(scanLike, '', { userAgent: '' });
  const found = discoverySettingsFrom(scanLike, startUrls);
  const channel = browserChannel(options);
  checkLauncherOptions(scanLike);
  let started: Promise<Browser> | undefined;
  const browser = (): Promise<Browser> =>
    (started ??= options.launch
      ? ownLauncher(options.launch)
      : launch(channel, false, { stealth: false, plugins: [] }).then((b) => b.browser));
  try {
    const userAgent =
      options.userAgent ??
      desktopUserAgent(await browserUserAgent(await browser()), userAgentSuffix());
    const settings = settingsFrom(scanLike, userAgent, { userAgent });
    const desktop = stateInfo('desktop', settings, settings);
    const starter = politeStarter(settings.delayMs);
    const discovery = await findPages({
      startUrls,
      found,
      settings,
      starter,
      newContext: async () => contextFor(await browser(), desktop, settings, options.requestFilter),
      options,
      done: 'listed',
    });
    return {
      pages: discovery.pages,
      discovery: discovery.info,
      unreachable: discovery.unreachable,
    };
  } finally {
    if (started) await (await started.catch(() => undefined))?.close().catch(() => undefined);
  }
}

/**
 * Scans the given pages with axe-core in headless Chromium and returns the
 * results. Writes screenshots into options.outDir; writes no reports (see
 * writeReports).
 */
export async function scan(options: ScanOptions): Promise<ScanResults> {
  const startUrls = validateUrls(options.urls);
  // Validate options before starting the browser.
  settingsFrom(options, '', { userAgent: '' });
  const found = discoverySettingsFrom(options, startUrls);
  const channel = browserChannel(options);
  const headed = options.headed ?? false;
  const extras = { stealth: options.stealth ?? false, plugins: options.browserPlugins ?? [] };
  checkLauncherOptions(options);
  const startedAt = new Date().toISOString();
  const { browser, plugins } = options.launch
    ? { browser: await ownLauncher(options.launch), plugins: [] }
    : await launch(channel, headed, extras);
  try {
    const own = await browserUserAgent(browser);
    const userAgent = options.userAgent ?? desktopUserAgent(own, userAgentSuffix());
    const settings = settingsFrom(options, userAgent, {
      userAgent: options.userAgent ?? mobileUserAgent(own, userAgentSuffix()),
    });
    // Discovery renders pages as on desktop.
    const desktop = stateInfo('desktop', settings, settings);
    const rules = selectAxeRules({
      version: settings.wcagVersion,
      level: settings.level,
      bestPractices: settings.bestPractices,
    });
    const starter = politeStarter(settings.delayMs);
    const newContext = (state: StateInfo): Promise<BrowserContext> =>
      contextFor(browser, state, settings, options.requestFilter);

    const discovery = await findPages({
      startUrls,
      found,
      settings,
      starter,
      newContext: () => newContext(desktop),
      options,
      done: 'scanned',
    });
    options.onSample?.(discovery.pages, discovery.info);
    const urls = discovery.pages.map((p) => p.url);
    const reasons = discovery.pages.map((p) => p.reasons);
    const width = String(urls.length).length < 2 ? 2 : String(urls.length).length;
    const results: PageScan[] = new Array<PageScan>(urls.length);
    let nextIndex = 0;

    const ibmCriteria = new Map<string, string[]>();
    const env: PageScanEnv = {
      settings,
      rules,
      outDir: options.outDir,
      screenshots: options.screenshots !== false,
      waitTurn: starter.waitTurn,
      consentData: consentData(),
      ...(settings.engines.includes('ibm')
        ? { ibm: { criteria: ibmCriteria, stats: { merged: 0, added: 0 }, ms: { axe: 0, ibm: 0 } } }
        : {}),
    };
    // One browser context per state for the whole scan, created when first used.
    const sessions = new Map<StateName, Promise<StateSession>>();
    const sessionFor = (state: StateInfo): Promise<StateSession> => {
      let session = sessions.get(state.name);
      if (!session) {
        session = newContext(state).then((context) => ({
          state,
          context,
          gate: new FirstPageGate(),
          bannerSeen: false,
        }));
        sessions.set(state.name, session);
      }
      return session;
    };
    const consentRecords: ConsentRecord[] = [];

    /** Scans one page in every state, one state after the other. */
    const scanOne = async (index: number): Promise<PageScan> => {
      const url = urls[index] ?? '';
      const number = index + 1;
      const name = `page-${String(number).padStart(width, '0')}`;
      const shot = new Map<string, Set<string>>();
      const done: { state: StateName; result: PageStateResult; issues: PageIssue[] }[] = [];
      const applied = new Set<string>();
      let facts: PageFacts | undefined;
      for (const state of settings.states) {
        const r = await scanPageInState(
          env,
          await sessionFor(state),
          url,
          number,
          name,
          shot,
          (reasons[index] ?? []).includes('sign-in page'),
        );
        done.push({ state: state.name, result: r.result, issues: r.issues });
        for (const rule of r.applied) applied.add(rule);
        if (r.consent) consentRecords.push(r.consent);
        if (r.facts) facts = r.facts;
      }
      const issues = placeIssues(mergeStates(done), number, url);
      return {
        page: pageFromStates(
          { number, url, reasons: reasons[index] ?? [] },
          done.map((d) => d.result),
          issues,
        ),
        issues,
        applied: [...applied],
        ...(facts ? { facts } : {}),
      };
    };

    const worker = async (): Promise<void> => {
      for (;;) {
        const index = nextIndex++;
        if (index >= urls.length) return;
        const done = await scanOne(index);
        results[index] = done;
        options.onPage?.(done.page, urls.length);
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(settings.concurrency, urls.length) }, () => worker()),
    );

    // Site checks compare the pages scanned on desktop.
    const scope = new Set(criteriaInScope(settings.wcagVersion, settings.level).map((c) => c.id));
    const site = siteChecks(
      results.flatMap((r) => (r.facts ? [{ number: r.page.number, facts: r.facts }] : [])),
      (c) => scope.has(c),
    );
    for (const r of results) {
      const found = site.issues.get(r.page.number);
      if (r.facts) r.applied.push(...site.applied);
      if (!found) continue;
      const placed = placeIssues(
        mergeStates([{ state: 'desktop', issues: found }]),
        r.page.number,
        r.page.url,
      );
      r.issues.push(...placed);
      const review = placed.filter((i) => !i.bestPractice && i.outcome === 'needs-review').length;
      r.page.needsReview += review;
      const desktop = r.page.states.find((st) => st.state === 'desktop');
      if (desktop) desktop.needsReview += review;
    }
    const pages = results.map((r) => r.page);
    const issues = orderIssues(
      groupSiteWide(
        results.flatMap((r) => r.issues),
        new Map(pages.map((p) => [p.number, p.url])),
      ),
    );
    // A criterion counts as tested only through rules that found something
    // to test on at least one page.
    const applied = new Set(results.flatMap((r) => r.applied));
    const rulesByCriterion = new Map<string, string[]>();
    const ownApplied = OWN_RULES.filter((r) => applied.has(r.id)).map((r) => r.id);
    for (const rule of [...rules.filter((r) => applied.has(r)), ...ownApplied]) {
      for (const c of axeRule(rule)?.criteria ?? ownRule(rule)?.criteria ?? []) {
        rulesByCriterion.set(c, [...(rulesByCriterion.get(c) ?? []), rule]);
      }
    }
    for (const [rule, criteria] of ibmCriteria) {
      for (const c of criteria) rulesByCriterion.set(c, [...(rulesByCriterion.get(c) ?? []), rule]);
    }
    if (env.ibm) {
      const { stats, ms } = env.ibm;
      options.log?.(
        `IBM Equal Access: ${String(stats.merged)} elements also reported by axe-core (merged), ${String(stats.added)} reported by IBM Equal Access only. Time in the engines: axe-core ${String(ms.axe)} ms, IBM Equal Access ${String(ms.ibm)} ms.`,
      );
    }
    const criteria = criteriaResults(
      settings.wcagVersion,
      settings.level,
      issues,
      rulesByCriterion,
    );
    const standards = standardsResults(
      selectProfiles(settings.profiles).standards,
      criteria,
      issues,
    );
    const scanned: ScanResults = {
      schemaVersion: RESULTS_SCHEMA_VERSION,
      tool: { name: '@acessivo/scanner', version, homepage: HOMEPAGE, repository: REPOSITORY },
      engines: [
        { name: AXE_ENGINE, version: axeVersion(), rulesRun: rules.length },
        ...(env.ibm
          ? [{ name: IBM_ENGINE, version: ibmVersion(), rulesRun: ibmCriteria.size }]
          : []),
        ...(ownApplied.length > 0
          ? [{ name: OWN_ENGINE, version, rulesRun: ownApplied.length }]
          : []),
      ],
      browser: {
        name: options.launch ? browser.browserType().name() : BROWSER_NAMES[channel],
        channel: options.launch ? 'custom' : channel,
        version: browser.version(),
        headless: !headed,
        userAgent: settings.userAgent,
        stealth: extras.stealth,
        plugins,
      },
      settings,
      discovery: discovery.info,
      consent: settings.states.flatMap((st) => consentRecords.filter((c) => c.state === st.name)),
      startedAt,
      finishedAt: new Date().toISOString(),
      disclaimer: DISCLAIMER,
      pages,
      issues,
      criteria,
      standards,
      statement: statementResult(pages, standards, startedAt),
      summary: summarize(pages, issues, criteria),
    };
    return options.baseline ? withComparison(scanned, compare(options.baseline, scanned)) : scanned;
  } finally {
    await browser.close();
  }
}
