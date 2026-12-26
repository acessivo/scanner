import { setTimeout as sleep } from 'node:timers/promises';

import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';

import { axeRule, selectAxeRules } from './data/axe-rules.js';
import { isWcagLevel, isWcagVersion } from './data/wcag.js';
import type { WcagLevel, WcagVersion } from './data/wcag.js';
import { AXE_ENGINE, axeVersion, placeIssues, runAxe } from './engines/axe.js';
import type { PageIssue } from './engines/axe.js';
import { elementScreenshot, pageScreenshot } from './browser/evidence.js';
import { ScanError, UsageError } from './errors.js';
import { DISCLAIMER } from './model/disclaimer.js';
import { criteriaResults, orderIssues, summarize } from './model/summary.js';
import { RESULTS_SCHEMA_VERSION } from './model/types.js';
import type { Issue, PageResult, ScanResults, ScanSettings, Viewport } from './model/types.js';
import { version } from './version.js';

export const HOMEPAGE = 'https://acessivo.com';
export const REPOSITORY = 'https://github.com/acessivo/scanner';

export interface ScanOptions {
  /** Pages to scan, as absolute http or https URLs. */
  urls: string[];
  /** Folder for evidence files (screenshots). It should exist and be empty. */
  outDir: string;
  wcagVersion?: WcagVersion;
  level?: WcagLevel;
  /** Also run best-practice rules, reported apart from WCAG results. Default false. */
  bestPractices?: boolean;
  viewport?: Viewport;
  /** Replaces the user agent. By default the scanner adds its name to Chromium's. */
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
  /** Called after each page. */
  onPage?: (page: PageResult, total: number) => void;
}

export const DEFAULTS = {
  wcagVersion: '2.2',
  level: 'AA',
  bestPractices: false,
  viewport: { width: 1280, height: 800 },
  timeoutMs: 30_000,
  waitAfterLoadMs: 500,
  delayMs: 1_000,
  concurrency: 2,
  maxScreenshotsPerIssue: 10,
} as const;

export const STATE_DESKTOP = 'desktop';

/** The user agent suffix that lets site owners identify the scanner. */
export function userAgentSuffix(): string {
  return `AcessivoScanner/${version} (+${REPOSITORY})`;
}

export function validateUrls(urls: string[]): string[] {
  if (urls.length === 0) throw new UsageError('Give at least one URL to scan.');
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

function settingsFrom(options: ScanOptions, userAgent: string): ScanSettings {
  const s: ScanSettings = {
    wcagVersion: options.wcagVersion ?? DEFAULTS.wcagVersion,
    level: options.level ?? DEFAULTS.level,
    bestPractices: options.bestPractices ?? DEFAULTS.bestPractices,
    viewport: options.viewport ?? { ...DEFAULTS.viewport },
    userAgent,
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

async function launch(): Promise<Browser> {
  try {
    return await chromium.launch();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/Executable doesn't exist|install/i.test(message)) {
      throw new ScanError(
        'Chromium for Playwright is not installed. Install it with: npx playwright install chromium',
      );
    }
    throw new ScanError(`Could not start Chromium: ${message}`);
  }
}

async function defaultUserAgent(browser: Browser): Promise<string> {
  const page = await browser.newPage();
  try {
    return `${await page.evaluate(() => navigator.userAgent)} ${userAgentSuffix()}`;
  } finally {
    await page.close();
  }
}

/** Waits so that page loads start at least delayMs apart. */
function politeStarter(delayMs: number): () => Promise<void> {
  let next = 0;
  return async () => {
    const now = Date.now();
    const start = Math.max(now, next);
    next = start + delayMs;
    if (start > now) await sleep(start - now);
  };
}

interface PageScan {
  page: PageResult;
  issues: Omit<Issue, 'id'>[];
  applied: string[];
}

async function loadAndCheck(
  page: Page,
  url: string,
  settings: ScanSettings,
  rules: string[],
): Promise<{
  finalUrl: string;
  httpStatus?: number;
  title: string;
  issues: PageIssue[];
  applied: string[];
}> {
  const response = await page.goto(url, { waitUntil: 'load', timeout: settings.timeoutMs });
  const httpStatus = response?.status();
  if (httpStatus !== undefined && httpStatus >= 400) {
    throw new Error(`the server answered with HTTP status ${String(httpStatus)}`);
  }
  const type = (await response?.headerValue('content-type')) ?? '';
  if (type !== '' && !/html|xml/i.test(type)) {
    throw new Error(`not an HTML page (content type ${type})`);
  }
  await page
    .waitForLoadState('networkidle', { timeout: Math.min(5_000, settings.timeoutMs) })
    .catch(() => undefined);
  if (settings.waitAfterLoadMs > 0) await sleep(settings.waitAfterLoadMs);
  const title = await page.title();
  const { issues, applied } = await runAxe(page, rules);
  return {
    finalUrl: page.url(),
    ...(httpStatus === undefined ? {} : { httpStatus }),
    title,
    issues,
    applied,
  };
}

function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  // Playwright messages carry a call log after the first line.
  return (message.split('\n')[0] ?? message).replace(/^page\.goto: /, '');
}

/**
 * Scans the given pages with axe-core in headless Chromium and returns the
 * results. Writes screenshots into options.outDir; writes no reports (see
 * writeReports).
 */
export async function scan(options: ScanOptions): Promise<ScanResults> {
  const urls = validateUrls(options.urls);
  // Validate options before starting the browser.
  settingsFrom(options, '');
  const startedAt = new Date().toISOString();
  const browser = await launch();
  try {
    const userAgent = options.userAgent ?? (await defaultUserAgent(browser));
    const settings = settingsFrom(options, userAgent);
    const rules = selectAxeRules({
      version: settings.wcagVersion,
      level: settings.level,
      bestPractices: settings.bestPractices,
    });
    const width = String(urls.length).length < 2 ? 2 : String(urls.length).length;
    const waitTurn = politeStarter(settings.delayMs);
    const results: PageScan[] = new Array<PageScan>(urls.length);
    let nextIndex = 0;

    const scanOne = async (index: number): Promise<PageScan> => {
      const url = urls[index] ?? '';
      const number = index + 1;
      const name = `page-${String(number).padStart(width, '0')}`;
      await waitTurn();
      const context = await browser.newContext({
        viewport: settings.viewport,
        userAgent: settings.userAgent,
      });
      const filter = options.requestFilter;
      if (filter) {
        await context.route('**/*', (route) =>
          filter(route.request().url()) ? route.continue() : route.abort('blockedbyclient'),
        );
      }
      const page = await context.newPage();
      const base: Omit<PageResult, 'status' | 'failures' | 'needsReview'> = {
        number,
        url,
        state: STATE_DESKTOP,
        scannedAt: new Date().toISOString(),
      };
      try {
        const loaded = await loadAndCheck(page, url, settings, rules);
        const screenshot =
          options.screenshots === false
            ? undefined
            : await pageScreenshot(page, options.outDir, name).catch(() => undefined);
        for (const issue of loaded.issues) {
          const tag = issue.outcome === 'fail' ? '' : '-review';
          let n = 0;
          for (const node of issue.nodes) {
            if (n >= settings.maxScreenshotsPerIssue) break;
            n += 1;
            const shot = await elementScreenshot(
              page,
              node.selector,
              options.outDir,
              `${name}-${issue.ruleId}${tag}-${String(n)}`,
            );
            if (shot) node.screenshot = shot;
          }
        }
        const placed = placeIssues(loaded.issues, number, url, STATE_DESKTOP);
        const wcag = placed.filter((i) => !i.bestPractice);
        return {
          page: {
            ...base,
            finalUrl: loaded.finalUrl,
            ...(loaded.httpStatus === undefined ? {} : { httpStatus: loaded.httpStatus }),
            title: loaded.title,
            status: 'scanned',
            ...(screenshot ? { screenshot } : {}),
            failures: wcag.filter((i) => i.outcome === 'fail').length,
            needsReview: wcag.filter((i) => i.outcome === 'needs-review').length,
          },
          issues: placed,
          applied: loaded.applied,
        };
      } catch (err) {
        return {
          page: {
            ...base,
            status: 'failed',
            error: errorMessage(err),
            failures: 0,
            needsReview: 0,
          },
          issues: [],
          applied: [],
        };
      } finally {
        await context.close().catch(() => undefined);
      }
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

    const pages = results.map((r) => r.page);
    const issues = orderIssues(results.flatMap((r) => r.issues));
    // A criterion counts as tested only through rules that found something
    // to test on at least one page.
    const applied = new Set(results.flatMap((r) => r.applied));
    const rulesByCriterion = new Map<string, string[]>();
    for (const rule of rules.filter((r) => applied.has(r))) {
      for (const c of axeRule(rule)?.criteria ?? []) {
        rulesByCriterion.set(c, [...(rulesByCriterion.get(c) ?? []), rule]);
      }
    }
    const criteria = criteriaResults(
      settings.wcagVersion,
      settings.level,
      issues,
      rulesByCriterion,
    );
    return {
      schemaVersion: RESULTS_SCHEMA_VERSION,
      tool: { name: '@acessivo/scanner', version, homepage: HOMEPAGE, repository: REPOSITORY },
      engines: [{ name: AXE_ENGINE, version: axeVersion(), rulesRun: rules.length }],
      browser: { name: 'chromium', version: browser.version(), userAgent: settings.userAgent },
      settings,
      startedAt,
      finishedAt: new Date().toISOString(),
      disclaimer: DISCLAIMER,
      pages,
      issues,
      criteria,
      summary: summarize(pages, issues, criteria),
    };
  } finally {
    await browser.close();
  }
}
