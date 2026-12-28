// Loads and checks one page in one state (SCANNER.md section 5, "Per page").

import { setTimeout as sleep } from 'node:timers/promises';

import type { BrowserContext, Page } from 'playwright';

import {
  bannerContext,
  bannerHtml,
  bannerSelectorText,
  checkBanner,
  closePopup,
  detectBanner,
  dismissBanner,
  keyboardDismissIssue,
} from './browser/consent.js';
import type { Banner, ConsentData } from './browser/consent.js';
import { POPUP_CONTAINER, runInPage } from './browser/consent-page.js';
import { elementScreenshot, pageScreenshot, viewportScreenshot } from './browser/evidence.js';
import {
  BlockedError,
  blockedStatusReason,
  challengeReason,
  scrollThrough,
} from './browser/load.js';
import {
  findCover,
  findGate,
  GatedError,
  HTTP_AUTH_REASON,
  signInReason,
} from './browser/markers.js';
import { keyboardWalk } from './checks/keyboard.js';
import { contentChecks } from './checks/content.js';
import type { PageFacts } from './checks/content.js';
import { takeInventory } from './checks/inventory.js';
import { analyseStatement, looksLikeStatement } from './checks/statement.js';
import type { StatementFacts } from './checks/statement.js';
import { desktopLayoutChecks, orientationCheck } from './checks/layout.js';
import { criteriaInScope } from './data/wcag.js';
import { runAxe } from './engines/axe.js';
import { runIbm } from './engines/ibm.js';
import { mergeEngines } from './model/merge.js';
import type { EngineMergeStats } from './model/merge.js';
import type { AxeTarget, PageIssue } from './engines/axe.js';
import type {
  ConsentRecord,
  CoveredMarker,
  FocusOrder,
  PageStateResult,
  ScanSettings,
  StateInfo,
} from './model/types.js';

/** How long to look for a cookie banner on the first page of a state. */
const BANNER_WAIT_MS = 3_000;

/** A place in the gate: whether this page is the first, and how to let the next one through. */
export interface GateTicket {
  first: boolean;
  /** Lets the next page through; settled when this page dealt with the cookie banner. */
  done: (settled: boolean) => void;
}

/**
 * Lets pages through one at a time, in page order, until a page of the state
 * has loaded and dealt with the cookie banner, so the first page meets the
 * banner and answers it before other pages of the same state load. Page
 * order matters: pages go through the states one after the other, so a later
 * page could otherwise reach a state before the first page does. Every page
 * of the scan enters the gate of every state once. The rest of each page's
 * audit runs outside the gate.
 */
export class FirstPageGate {
  private settled = false;
  /** The page number whose turn it is. */
  private turn = 1;
  private readonly waiting = new Map<number, () => void>();

  private isSettled(): boolean {
    return this.settled;
  }

  /** Waits for the turn of page `number` (1-based), unless the gate is already settled. */
  async enter(number: number): Promise<GateTicket> {
    const pass: GateTicket = { first: false, done: () => undefined };
    if (this.isSettled()) return pass;
    if (number > this.turn) {
      await new Promise<void>((resolve) => {
        this.waiting.set(number, resolve);
      });
    }
    // Another page may have settled the gate while this one waited.
    if (this.isSettled()) return pass;
    let open = true;
    return {
      first: true,
      done: (settled) => {
        if (!open) return;
        open = false;
        if (settled) {
          this.settled = true;
          for (const wake of this.waiting.values()) wake();
          this.waiting.clear();
          return;
        }
        this.turn += 1;
        const next = this.waiting.get(this.turn);
        if (next) {
          this.waiting.delete(this.turn);
          next();
        }
      },
    };
  }
}

/** One browser context per state for the whole scan, so a consent choice carries to later pages. */
export interface StateSession {
  state: StateInfo;
  context: BrowserContext;
  gate: FirstPageGate;
  /** A cookie banner was found on the first page of the state. */
  bannerSeen: boolean;
}

export interface PageScanEnv {
  settings: ScanSettings;
  rules: string[];
  outDir: string;
  screenshots: boolean;
  waitTurn: () => Promise<void>;
  consentData: ConsentData;
  /** For the second engine: its rules that ran with their criteria, merge counts and time spent. */
  ibm?: {
    criteria: Map<string, string[]>;
    stats: EngineMergeStats;
    ms: { axe: number; ibm: number };
  };
}

export interface StateScan {
  result: PageStateResult;
  issues: PageIssue[];
  applied: string[];
  /** What happened with the cookie banner, on the first page of the state. */
  consent?: ConsentRecord;
  /** What the site checks compare across pages, from the desktop state. */
  facts?: PageFacts;
}

export function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  // Playwright messages carry a call log after the first line.
  return (message.split('\n')[0] ?? message).replace(/^page\.goto: /, '');
}

/**
 * Loads the page. `signInPage` is set for a page sampled as the sign-in
 * page: being sent to a sign-in page is then what was asked for, not a gate.
 */
async function load(
  page: Page,
  url: string,
  settings: ScanSettings,
  signInPage: boolean,
): Promise<number | undefined> {
  const response = await page
    .goto(url, { waitUntil: 'load', timeout: settings.timeoutMs })
    .catch((err: unknown) => {
      // Chromium gives up on an HTTP authentication challenge it has no credentials for.
      if (errorMessage(err).includes('ERR_INVALID_AUTH_CREDENTIALS')) {
        throw new GatedError('sign-in', HTTP_AUTH_REASON);
      }
      throw err;
    });
  const httpStatus = response?.status();
  const refused = blockedStatusReason(httpStatus);
  if (refused) throw new BlockedError(refused);
  const signIn = signInReason(url, page.url(), httpStatus, { signInPage });
  if (signIn) throw new GatedError('sign-in', signIn);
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
  const challenge = await challengeReason(page);
  if (challenge) throw new BlockedError(challenge);
  return httpStatus;
}

function tag(issues: PageIssue[], component: 'consent banner' | 'pop-up'): PageIssue[] {
  return issues.map((i) => ({ ...i, component }));
}

/**
 * Takes element screenshots for the issues, skipping elements already shown
 * in an earlier state (shot holds them, by rule and outcome).
 */
async function captureElements(
  page: Page,
  issues: PageIssue[],
  env: PageScanEnv,
  prefix: string,
  shot: Map<string, Set<string>>,
): Promise<void> {
  if (!env.screenshots) return;
  for (const issue of issues) {
    const key = [issue.ruleId, issue.outcome, issue.component ?? ''].join('\u0000');
    const done = shot.get(key) ?? new Set<string>();
    shot.set(key, done);
    const kind = issue.outcome === 'fail' ? '' : '-review';
    const part =
      issue.component === 'consent banner' ? '-consent' : issue.component ? '-popup' : '';
    let n = 0;
    for (const node of issue.nodes) {
      if (done.has(node.selector)) continue;
      if (n >= env.settings.maxScreenshotsPerIssue) break;
      n += 1;
      const file = await elementScreenshot(
        page,
        node.selector,
        env.outDir,
        `${prefix}${part}-${issue.ruleId}${kind}-${String(n)}`,
      );
      if (file) {
        node.screenshot = file;
        done.add(node.selector);
      }
    }
  }
}

/**
 * The first page of a state: audits the cookie banner with it showing, then
 * deals with it as the consent mode says, then audits and closes the
 * pop-ups named with --dismiss.
 */
async function firstPageConsent(
  page: Page,
  env: PageScanEnv,
  session: StateSession,
  number: number,
  prefix: string,
  shot: Map<string, Set<string>>,
): Promise<{
  issues: PageIssue[];
  applied: string[];
  exclude: AxeTarget[];
  record: ConsentRecord;
}> {
  const { consent } = env.settings;
  const issues: PageIssue[] = [];
  const applied: string[] = [];
  const exclude: AxeTarget[] = [];
  const banner = await detectBanner(page, env.consentData, BANNER_WAIT_MS);
  const record: ConsentRecord = {
    state: session.state.name,
    page: number,
    found: banner !== undefined,
    dismissedBy: 'none',
    popups: [],
  };
  if (banner) {
    session.bannerSeen = true;
    Object.assign(record, {
      ...(banner.platform ? { platform: banner.platform.name } : {}),
      how: banner.how,
      tcf: banner.tcf,
      selector: bannerSelectorText(banner),
    });
    if (env.screenshots) {
      const file = await viewportScreenshot(page, env.outDir, `${prefix}-consent`).catch(
        () => undefined,
      );
      if (file) record.screenshot = file;
    }
    const audit = await runAxe(page, env.rules, { include: bannerContext(banner) }).catch(() => ({
      issues: [],
      applied: [],
    }));
    const checks = await checkBanner(page, banner);
    const found = tag([...audit.issues, ...checks.issues], 'consent banner');
    await captureElements(page, found, env, prefix, shot);
    issues.push(...found);
    applied.push(...audit.applied, ...checks.applied, 'consent-keyboard-dismiss');
    record.modal = checks.modal;
    record.tabStops = checks.tabStops;

    const html = await bannerHtml(banner);
    const d = await dismissBanner(page, banner, consent.mode, env.consentData, consent.selector);
    record.dismissedBy = d.dismissedBy;
    if (d.control) record.control = d.control;
    if (d.note) record.note = d.note;
    if (d.keyboardFailed) {
      issues.push(...tag([keyboardDismissIssue(banner, html, d.control)], 'consent banner'));
    }
    if (d.dismissedBy === 'left') exclude.push(bannerContext(banner));
  }
  for (const selector of consent.dismiss) {
    const container = await runInPage<string | null>(
      page.mainFrame(),
      POPUP_CONTAINER,
      selector,
    ).catch(() => null);
    if (container) {
      const audit = await runAxe(page, env.rules, { include: container }).catch(() => ({
        issues: [],
        applied: [],
      }));
      const found = tag(audit.issues, 'pop-up');
      await captureElements(page, found, env, prefix, shot);
      issues.push(...found);
      applied.push(...audit.applied);
    }
    const closedBy = await closePopup(page, selector);
    if (closedBy) record.popups.push({ selector, closedBy });
  }
  return { issues, applied, exclude, record };
}

/** Later pages: the choice is normally stored; answer a banner that shows again, silently. */
async function laterPageConsent(
  page: Page,
  env: PageScanEnv,
  session: StateSession,
): Promise<AxeTarget[]> {
  const { consent } = env.settings;
  const exclude: AxeTarget[] = [];
  // Hidden or left banners come back on every page; answered ones should not.
  const wait =
    session.bannerSeen && (consent.mode === 'hide' || consent.mode === 'leave')
      ? BANNER_WAIT_MS
      : 0;
  const banner: Banner | undefined = await detectBanner(page, env.consentData, wait);
  if (banner) {
    const d = await dismissBanner(page, banner, consent.mode, env.consentData, consent.selector);
    if (d.dismissedBy === 'left') exclude.push(bannerContext(banner));
  }
  for (const selector of consent.dismiss) await closePopup(page, selector);
  return exclude;
}

/** Loads one page in one state and runs every check on it. */
export async function scanPageInState(
  env: PageScanEnv,
  session: StateSession,
  url: string,
  number: number,
  name: string,
  shot: Map<string, Set<string>>,
  /** The page was sampled as the sign-in page. */
  signInPage = false,
): Promise<StateScan> {
  const { settings } = env;
  const state = session.state;
  const prefix = `${name}-${state.name}`;
  const ticket = await session.gate.enter(number);
  const first = ticket.first;
  let page: Page;
  try {
    await env.waitTurn();
    page = await session.context.newPage();
  } catch (err) {
    ticket.done(false);
    throw err;
  }
  const scannedAt = new Date().toISOString();
  try {
    let httpStatus = await load(page, url, settings, signInPage);
    const loadedUrl = page.url();
    const issues: PageIssue[] = [];
    const applied = new Set<string>();
    let exclude: AxeTarget[];
    let consent: ConsentRecord | undefined;
    if (first) {
      const c = await firstPageConsent(page, env, session, number, prefix, shot);
      issues.push(...c.issues);
      for (const r of c.applied) applied.add(r);
      exclude = c.exclude;
      consent = c.record;
    } else {
      exclude = await laterPageConsent(page, env, session);
    }
    ticket.done(true);
    // Some banners reload or leave the page when answered.
    await page.waitForLoadState('load', { timeout: 5_000 }).catch(() => undefined);
    if (page.url() !== loadedUrl) {
      await env.waitTurn();
      httpStatus = await load(page, url, settings, signInPage);
    }
    if (settings.scroll) {
      await scrollThrough(page, Math.min(5_000, settings.timeoutMs));
    }
    if (settings.waitAfterLoadMs > 0) await sleep(settings.waitAfterLoadMs);
    const title = await page.title();
    // Gates are never answered: the page is not audited. Issues in a cookie
    // banner or pop-up audited on this page above are still reported.
    const gate = await findGate(page);
    if (gate) {
      const screenshot = env.screenshots
        ? await pageScreenshot(page, env.outDir, `${prefix}-gated`).catch(() => undefined)
        : undefined;
      const wcag = issues.filter((i) => !i.bestPractice);
      return {
        result: {
          state: state.name,
          status: 'gated',
          error: gate.reason,
          gate: gate.gate,
          finalUrl: page.url(),
          ...(httpStatus === undefined ? {} : { httpStatus }),
          title,
          ...(screenshot ? { screenshot } : {}),
          scannedAt,
          failures: wcag.filter((i) => i.outcome === 'fail').length,
          needsReview: wcag.filter((i) => i.outcome === 'needs-review').length,
        },
        issues,
        applied: [...applied],
        ...(consent ? { consent } : {}),
      };
    }
    const cover = await findCover(
      page,
      exclude.filter((t): t is string => typeof t === 'string'),
    );
    let covered: CoveredMarker | undefined;
    if (cover) {
      const shotFile = env.screenshots
        ? await viewportScreenshot(page, env.outDir, `${prefix}-covered`).catch(() => undefined)
        : undefined;
      covered = { ...cover, ...(shotFile ? { screenshot: shotFile } : {}) };
    }
    const axeStart = Date.now();
    const main = await runAxe(page, env.rules, { exclude });
    for (const r of main.applied) applied.add(r);
    let found = main.issues;
    if (env.ibm) {
      const ibmStart = Date.now();
      env.ibm.ms.axe += ibmStart - axeStart;
      const known = main.issues.flatMap((i) =>
        i.nodes.map((n) => n.selector).filter((s) => !s.includes(' >>> ')),
      );
      const second = await runIbm(page, settings, {
        known,
        exclude: exclude.filter((t): t is string => typeof t === 'string'),
      });
      env.ibm.ms.ibm += Date.now() - ibmStart;
      for (const [rule, criteria] of Object.entries(second.criteria)) {
        env.ibm.criteria.set(rule, criteria);
        applied.add(rule);
      }
      const wanted = second.issues.filter((i) => settings.bestPractices || !i.bestPractice);
      found = mergeEngines(main.issues, wanted, env.ibm.stats);
    }
    const screenshot = env.screenshots
      ? await pageScreenshot(page, env.outDir, prefix).catch(() => undefined)
      : undefined;
    await captureElements(page, found, env, prefix, shot);
    issues.push(...found);
    const scope = new Set(criteriaInScope(settings.wcagVersion, settings.level).map((c) => c.id));
    const inScope = (c: string): boolean => scope.has(c);
    const plainExclude = exclude.filter((t): t is string => typeof t === 'string');
    // The keyboard walk runs on desktop only: it is about keyboard users.
    let focusOrder: FocusOrder | undefined;
    if (state.name === 'desktop') {
      const walk = await keyboardWalk(page, {
        exclude: plainExclude,
        inScope,
        ...(env.screenshots
          ? { screenshot: { outDir: env.outDir, name: `${prefix}-focus-order` } }
          : {}),
      }).catch(() => undefined);
      if (walk) {
        await captureElements(page, walk.issues, env, prefix, shot);
        issues.push(...walk.issues);
        for (const r of walk.applied) applied.add(r);
        focusOrder = walk.focusOrder;
      }
    }
    // Layout checks: reflow, zoom and text spacing on desktop, orientation on mobile.
    const layoutOptions = {
      inScope,
      exclude: plainExclude,
      capture: (found: PageIssue[]) => captureElements(page, found, env, prefix, shot),
    };
    const layout =
      state.name === 'desktop'
        ? await desktopLayoutChecks(page, state.viewport, layoutOptions).catch(() => undefined)
        : state.name === 'mobile'
          ? await orientationCheck(page, state.viewport, layoutOptions).catch(() => undefined)
          : undefined;
    if (layout) {
      issues.push(...layout.issues);
      for (const r of layout.applied) applied.add(r);
    }
    // Motion, skip links, titles and language, on desktop.
    let facts: PageFacts | undefined;
    if (state.name === 'desktop') {
      const content = await contentChecks(page, {
        inScope,
        capture: layoutOptions.capture,
      }).catch(() => undefined);
      if (content) {
        issues.push(...content.issues);
        for (const r of content.applied) applied.add(r);
        facts = content.facts;
      }
    }
    // The page inventory for the manual guidelines, on desktop.
    const inventory =
      state.name === 'desktop' ? await takeInventory(page).catch(() => undefined) : undefined;
    // A page that looks like an accessibility statement: the items it has.
    const heading = inventory?.headings.find((h) => h.level === 1)?.text ?? '';
    const statement =
      state.name === 'desktop' && looksLikeStatement(title, heading, page.url())
        ? await readStatement(page).catch(() => undefined)
        : undefined;
    const wcag = issues.filter((i) => !i.bestPractice);
    return {
      result: {
        state: state.name,
        status: 'scanned',
        finalUrl: page.url(),
        ...(httpStatus === undefined ? {} : { httpStatus }),
        title,
        ...(screenshot ? { screenshot } : {}),
        ...(covered ? { covered } : {}),
        ...(focusOrder ? { focusOrder } : {}),
        ...(inventory ? { inventory } : {}),
        ...(statement ? { statement } : {}),
        scannedAt,
        failures: wcag.filter((i) => i.outcome === 'fail').length,
        needsReview: wcag.filter((i) => i.outcome === 'needs-review').length,
      },
      issues,
      applied: [...applied],
      ...(consent ? { consent } : {}),
      ...(facts ? { facts } : {}),
    };
  } catch (err) {
    // Not settled: the next page of the state meets the banner instead.
    ticket.done(false);
    // A blocked or gated page is kept with a screenshot of what the site showed.
    const blocked = err instanceof BlockedError;
    const gated = err instanceof GatedError;
    const screenshot =
      (blocked || gated) && env.screenshots
        ? await pageScreenshot(
            page,
            env.outDir,
            `${prefix}-${blocked ? 'blocked' : 'gated'}`,
          ).catch(() => undefined)
        : undefined;
    return {
      result: {
        state: state.name,
        status: blocked ? 'blocked' : gated ? 'gated' : 'failed',
        error: errorMessage(err),
        ...(gated ? { gate: err.gate } : {}),
        ...(screenshot ? { screenshot } : {}),
        scannedAt,
        failures: 0,
        needsReview: 0,
      },
      issues: [],
      applied: [],
    };
  } finally {
    ticket.done(false);
    await page.close().catch(() => undefined);
  }
}

/** Reads the text of a statement page and finds the items of a model statement in it. */
async function readStatement(page: Page): Promise<StatementFacts> {
  // A string, like the other page scripts, since this package does not use the DOM types.
  const { text, contacts } = await page.evaluate<{ text: string; contacts: number }>(`({
    text: (document.body.innerText || '').slice(0, 300000),
    contacts: document.querySelectorAll('a[href^="mailto:" i], a[href^="tel:" i]').length,
  })`);
  return analyseStatement(text, contacts);
}
