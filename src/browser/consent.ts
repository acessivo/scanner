import { setTimeout as sleep } from 'node:timers/promises';

import type { Frame, Locator, Page } from 'playwright';

import { ownIssue } from '../checks/rules.js';
import { readDataFile } from '../data/load.js';
import type { PageIssue } from '../engines/axe.js';
import type { ConsentMode, ConsentRecord } from '../model/types.js';
import {
  CALL_FUNCTIONS,
  DETECT_HEURISTIC,
  FOCUS_IN,
  FOCUS_RESET,
  HAS_GLOBAL,
  HAS_TCF,
  HIDE,
  MARK_CONTROL,
  OUTER_HTML,
  runInPage,
  SEMANTICS,
  STILL_SHOWING,
  UNMARK_CONTROL,
} from './consent-page.js';

export const CONSENT_MODES: readonly ConsentMode[] = ['reject', 'accept', 'hide', 'leave'];

export interface ConsentPlatform {
  id: string;
  name: string;
  /** The banner's container, in the page or in `frame`. */
  banner: string;
  /** An element that is visible only while the banner shows, when the container is not. */
  visible?: string;
  /** The iframe the banner is in, when it is in one. */
  frame?: string;
  /** Controls that reject all non-essential cookies, in order of preference. */
  reject?: string[];
  /** Controls that accept all cookies. */
  accept?: string[];
  /** The platform's functions to reject all, called in order, such as OneTrust.RejectAll(). */
  rejectCalls?: PlatformCall[];
  acceptCalls?: PlatformCall[];
  /** Controls that mean the banner offers a paid alternative to consent; such banners are never answered. */
  payWall?: string[];
  sources: string[];
  note?: string;
}

export interface PlatformCall {
  function: string;
  args?: (string | number | boolean)[];
}

export interface ConsentWords {
  /** Words that name cookies or consent, to recognise a banner. */
  banner: string[];
  reject: string[];
  accept: string[];
}

export interface ConsentData {
  title: string;
  lastReviewed: string;
  sources: string[];
  platforms: ConsentPlatform[];
  /** Words in a control's label that mean a price or a subscription ("consent or pay"). */
  payWords: string[];
  /** Word lists by language. */
  words: Record<string, ConsentWords>;
}

let cached: ConsentData | undefined;

export function consentData(): ConsentData {
  cached ??= readDataFile('consent.json') as ConsentData;
  return cached;
}

/** A cookie banner found on a page. */
export interface Banner {
  frame: Frame;
  /** The iframe the banner is in, as a selector in the page. */
  frameSelector?: string;
  /** The banner's container, as a selector in its frame. */
  selector: string;
  /** The element to check for visibility (it may be inside a shadow root). */
  visibleSelector: string;
  platform?: ConsentPlatform;
  how: 'platform' | 'heuristic';
  /** The page has the IAB TCF API, so the banner is likely a TCF platform's. */
  tcf: boolean;
}

/** The banner as an axe-core context: a selector, or a path through an iframe. */
export function bannerContext(banner: Banner): string | string[] {
  return banner.frameSelector ? [banner.frameSelector, banner.selector] : banner.selector;
}

async function isVisible(locator: Locator): Promise<boolean> {
  return locator
    .first()
    .isVisible()
    .catch(() => false);
}

/** A selector for an iframe element, from its id, name or address. */
async function frameSelectorOf(frame: Frame): Promise<string | undefined> {
  const el = await frame.frameElement().catch(() => null);
  if (!el) return undefined;
  try {
    for (const attr of ['id', 'name', 'src'] as const) {
      const value = await el.getAttribute(attr);
      if (value) return `iframe[${attr}=${JSON.stringify(value)}]`;
    }
    return undefined;
  } finally {
    await el.dispose();
  }
}

/** A known platform's banner, if one is showing. */
async function findPlatform(
  page: Page,
  platform: ConsentPlatform,
  tcf: boolean,
): Promise<Banner | undefined> {
  let frame = page.mainFrame();
  if (platform.frame) {
    if (!(await isVisible(page.locator(platform.frame)))) return undefined;
    const handle = await page
      .locator(platform.frame)
      .first()
      .elementHandle({ timeout: 1_000 })
      .catch(() => null);
    const inner = await handle?.contentFrame();
    await handle?.dispose();
    if (!inner) return undefined;
    frame = inner;
  }
  const visibleSelector = platform.visible ?? platform.banner;
  if (!(await isVisible(frame.locator(visibleSelector)))) return undefined;
  return {
    frame,
    ...(platform.frame ? { frameSelector: platform.frame } : {}),
    selector: platform.banner,
    visibleSelector,
    platform,
    how: 'platform',
    tcf,
  };
}

async function findOnce(page: Page, data: ConsentData): Promise<Banner | undefined> {
  const main = page.mainFrame();
  const tcf = await runInPage<boolean>(main, HAS_TCF).catch(() => false);
  const known = await Promise.all(data.platforms.map((p) => findPlatform(page, p, tcf)));
  const platformBanner = known.find((b) => b !== undefined);
  if (platformBanner) return platformBanner;
  const words = Object.values(data.words).flatMap((w) => w.banner);
  for (const frame of page.frames()) {
    if (frame !== main && frame.parentFrame() !== main) continue;
    const found = await runInPage<{ selector: string } | null>(
      frame,
      DETECT_HEURISTIC,
      words,
    ).catch(() => null);
    if (!found) continue;
    const frameSelector = frame === main ? undefined : await frameSelectorOf(frame);
    if (frame !== main && !frameSelector) continue;
    return {
      frame,
      ...(frameSelector ? { frameSelector } : {}),
      selector: found.selector,
      visibleSelector: found.selector,
      how: 'heuristic',
      tcf,
    };
  }
  return undefined;
}

/**
 * Whether the page shows signs of a consent platform that has not shown its
 * banner yet: the IAB TCF API, or a known platform's container or iframe.
 */
async function platformHints(page: Page, data: ConsentData): Promise<boolean> {
  if (await runInPage<boolean>(page.mainFrame(), HAS_TCF).catch(() => false)) return true;
  const selectors = data.platforms.map((p) => p.frame ?? p.banner).join(', ');
  return (
    (await page
      .locator(selectors)
      .count()
      .catch(() => 0)) > 0
  );
}

/** How long to keep looking when the page shows no sign of a consent platform. */
const NO_HINT_WAIT_MS = 1_000;

/**
 * Looks for a cookie banner: known platforms first, then by its look.
 * Banners often appear a moment after the page loads, so it keeps looking
 * for up to waitMs when the page shows signs of a consent platform, and
 * for a shorter time otherwise.
 */
export async function detectBanner(
  page: Page,
  data: ConsentData,
  waitMs: number,
): Promise<Banner | undefined> {
  const first = await findOnce(page, data);
  if (first || waitMs === 0) return first;
  const end =
    Date.now() + ((await platformHints(page, data)) ? waitMs : Math.min(waitMs, NO_HINT_WAIT_MS));
  for (;;) {
    const banner = await findOnce(page, data);
    if (banner || Date.now() >= end) return banner;
    await sleep(250);
  }
}

async function stillShowing(banner: Banner): Promise<boolean> {
  if (banner.frame.isDetached()) return false;
  if (banner.visibleSelector !== banner.selector) {
    return isVisible(banner.frame.locator(banner.visibleSelector));
  }
  return runInPage<boolean>(banner.frame, STILL_SHOWING, banner.selector).catch(() => false);
}

async function waitGone(banner: Banner, timeoutMs: number): Promise<boolean> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    if (!(await stillShowing(banner))) return true;
    if (Date.now() >= end) return false;
    await sleep(150);
  }
}

/** Most Tab presses to look for the banner. */
const MAX_TAB_STOPS = 60;

interface Semantics {
  hasDialogRole: boolean;
  named: boolean;
  isModal: boolean;
  ariaModal: boolean;
  looksModal: boolean;
  backgroundHidden: boolean;
}

/**
 * The scanner's own checks on the banner (SCANNER.md section 5, "The banner
 * audit"): keyboard reach and dialog semantics. Moves focus only.
 */
export async function checkBanner(
  page: Page,
  banner: Banner,
): Promise<{ issues: PageIssue[]; applied: string[]; modal: boolean; tabStops: number | null }> {
  const main = page.mainFrame();
  const issues: PageIssue[] = [];
  const html = await runInPage<string>(banner.frame, OUTER_HTML, banner.selector).catch(() => '');
  const node = (summary: string) => ({ selector: bannerSelectorText(banner), html, summary });

  // Keyboard reach: Tab from the start of the page.
  await runInPage(main, FOCUS_RESET).catch(() => undefined);
  const target = banner.frameSelector ?? banner.selector;
  let tabStops: number | null = null;
  for (let i = 1; i <= MAX_TAB_STOPS; i++) {
    await page.keyboard.press('Tab');
    if (await runInPage<boolean>(main, FOCUS_IN, target).catch(() => false)) {
      tabStops = i;
      break;
    }
  }
  await runInPage(main, FOCUS_RESET).catch(() => undefined);
  if (tabStops === null) {
    issues.push(
      ownIssue('consent-keyboard-reach', 'needs-review', [
        node(
          `Focus did not reach the cookie banner within ${String(MAX_TAB_STOPS)} presses of Tab from the start of the page. Check that keyboard users can reach and answer it.`,
        ),
      ]),
    );
  }

  const s = await runInPage<Semantics | null>(banner.frame, SEMANTICS, banner.selector).catch(
    () => null,
  );
  const modal = s ? s.looksModal : false;
  if (s?.looksModal && (!s.hasDialogRole || !s.named)) {
    issues.push(
      ownIssue('consent-dialog-role', 'needs-review', [
        node(
          !s.hasDialogRole
            ? 'The banner covers or blocks the page but is not exposed as a dialog. Screen reader users may not know it is there or that it must be answered.'
            : 'The banner is a dialog without an accessible name. Give it a name with aria-labelledby or aria-label.',
        ),
      ]),
    );
  }
  if (s?.looksModal && !s.ariaModal && !s.isModal && !s.backgroundHidden) {
    issues.push(
      ownIssue('consent-background-hidden', 'needs-review', [
        node(
          'The banner blocks the page, but the content behind it is not hidden from assistive technologies (no aria-modal, modal dialog element or inert). Screen reader users can move behind the banner to content they cannot use.',
        ),
      ]),
    );
  }
  return {
    issues,
    applied: ['consent-keyboard-reach', 'consent-dialog-role', 'consent-background-hidden'],
    modal,
    tabStops,
  };
}

/** The banner's selector as shown in reports, through its iframe when it has one. */
export function bannerSelectorText(banner: Banner): string {
  return banner.frameSelector ? `${banner.frameSelector} >>> ${banner.selector}` : banner.selector;
}

export interface Dismissal {
  dismissedBy: ConsentRecord['dismissedBy'];
  /** The label of the control used. */
  control?: string;
  /** Why the scanner fell back to hiding the banner. */
  note?: string;
  /** The keyboard was tried and did not close the banner. */
  keyboardFailed: boolean;
}

function wordsFor(data: ConsentData, mode: 'reject' | 'accept'): string[] {
  return Object.values(data.words).flatMap((w) => w[mode]);
}

async function findControl(
  page: Page,
  banner: Banner,
  mode: 'reject' | 'accept',
  data: ConsentData,
  consentSelector: string | undefined,
): Promise<{ locator: Locator; label: string } | undefined> {
  if (consentSelector) {
    for (const frame of [banner.frame, page.mainFrame()]) {
      const locator = frame.locator(consentSelector).first();
      if (await isVisible(locator)) return { locator, label: consentSelector };
    }
  }
  for (const selector of (mode === 'reject' ? banner.platform?.reject : banner.platform?.accept) ??
    []) {
    const locator = banner.frame.locator(selector).first();
    if (await isVisible(locator)) {
      const label = ((await locator.innerText().catch(() => '')) || selector).trim();
      return { locator, label };
    }
  }
  const label = await runInPage<string | null>(banner.frame, MARK_CONTROL, {
    selector: banner.selector,
    words: wordsFor(data, mode),
    // Labels such as "accept only necessary" decline; never use them to accept.
    avoid: mode === 'accept' ? wordsFor(data, 'reject') : [],
  }).catch(() => null);
  if (label === null) return undefined;
  const locator = banner.frame.locator('[data-acessivo-control]').first();
  return (await isVisible(locator)) ? { locator, label } : undefined;
}

async function callPlatform(banner: Banner, mode: 'reject' | 'accept'): Promise<boolean> {
  const calls = mode === 'reject' ? banner.platform?.rejectCalls : banner.platform?.acceptCalls;
  const first = calls?.[0];
  if (!calls || !first) return false;
  const main = banner.frame.page().mainFrame();
  if (!(await runInPage<boolean>(main, HAS_GLOBAL, first.function).catch(() => false))) {
    return false;
  }
  return runInPage<boolean>(main, CALL_FUNCTIONS, calls).catch(() => false);
}

/** Whether the banner offers a paid alternative to consent ("consent or pay"). */
async function isPayWall(banner: Banner, data: ConsentData, label?: string): Promise<boolean> {
  for (const selector of banner.platform?.payWall ?? []) {
    if (await isVisible(banner.frame.locator(selector))) return true;
  }
  const text = (label ?? '').toLowerCase();
  return text !== '' && data.payWords.some((w) => text.includes(w));
}

/** Hides the banner without answering it. */
export async function hideBanner(banner: Banner | undefined, page: Page): Promise<void> {
  if (banner?.frameSelector) {
    await runInPage(page.mainFrame(), HIDE, banner.frameSelector).catch(() => undefined);
  } else {
    await runInPage(page.mainFrame(), HIDE, banner?.selector ?? null).catch(() => undefined);
  }
}

const GONE_TIMEOUT_MS = 2_500;

/**
 * Answers or hides the banner as the consent mode says (SCANNER.md section
 * 5, "Dismissal"): keyboard first, then a click, then the platform's own
 * function; hiding it when no control works.
 */
export async function dismissBanner(
  page: Page,
  banner: Banner,
  mode: ConsentMode,
  data: ConsentData,
  consentSelector?: string,
): Promise<Dismissal> {
  if (mode === 'leave') return { dismissedBy: 'left', keyboardFailed: false };
  if (mode === 'hide') {
    await hideBanner(banner, page);
    return { dismissedBy: 'hidden', keyboardFailed: false };
  }
  const control = await findControl(page, banner, mode, data, consentSelector);
  try {
    if (!consentSelector && (await isPayWall(banner, data, control?.label))) {
      await hideBanner(banner, page);
      return {
        dismissedBy: 'hidden',
        ...(control ? { control: control.label } : {}),
        note: 'the banner offers a paid alternative to consent ("consent or pay"), which the scanner never answers, so it was hidden instead',
        keyboardFailed: false,
      };
    }
    if (!control) {
      if ((await callPlatform(banner, mode)) && (await waitGone(banner, GONE_TIMEOUT_MS))) {
        return { dismissedBy: 'function', keyboardFailed: false };
      }
      await hideBanner(banner, page);
      return {
        dismissedBy: 'hidden',
        note: `no ${mode === 'reject' ? 'reject' : 'accept'} control was found, so the banner was hidden instead`,
        keyboardFailed: false,
      };
    }
    const focused = await control.locator
      .focus({ timeout: 1_000 })
      .then(() => true)
      .catch(() => false);
    if (focused) {
      await page.keyboard.press('Enter');
      if (await waitGone(banner, GONE_TIMEOUT_MS)) {
        return { dismissedBy: 'keyboard', control: control.label, keyboardFailed: false };
      }
    }
    const clicked = await control.locator
      .click({ timeout: 2_000 })
      .then(() => true)
      .catch(() => false);
    if (clicked && (await waitGone(banner, GONE_TIMEOUT_MS))) {
      return { dismissedBy: 'click', control: control.label, keyboardFailed: true };
    }
    if ((await callPlatform(banner, mode)) && (await waitGone(banner, GONE_TIMEOUT_MS))) {
      return { dismissedBy: 'function', control: control.label, keyboardFailed: true };
    }
    await hideBanner(banner, page);
    return {
      dismissedBy: 'hidden',
      control: control.label,
      note: 'the banner stayed open after its control was activated, so it was hidden instead',
      keyboardFailed: true,
    };
  } finally {
    await runInPage(banner.frame, UNMARK_CONTROL).catch(() => undefined);
  }
}

/** The issue for a banner that the keyboard could not answer. */
export function keyboardDismissIssue(banner: Banner, html: string, control?: string): PageIssue {
  return ownIssue('consent-keyboard-dismiss', 'needs-review', [
    {
      selector: bannerSelectorText(banner),
      html,
      summary: `Focusing the banner's ${control ? `"${control}" ` : ''}control and pressing Enter did not close the cookie banner. Check that keyboard users can answer it.`,
    },
  ]);
}

/** Banner HTML for evidence. */
export async function bannerHtml(banner: Banner): Promise<string> {
  return runInPage<string>(banner.frame, OUTER_HTML, banner.selector).catch(() => '');
}

/**
 * Closes another pop-up the user named with --dismiss, keyboard first.
 * Returns how it was closed, or undefined when it was not showing.
 */
export async function closePopup(
  page: Page,
  selector: string,
): Promise<'keyboard' | 'click' | 'still open' | undefined> {
  const locator = page.locator(selector).first();
  if (!(await isVisible(locator))) return undefined;
  const gone = async (): Promise<boolean> => {
    const end = Date.now() + GONE_TIMEOUT_MS;
    for (;;) {
      if (!(await isVisible(locator))) return true;
      if (Date.now() >= end) return false;
      await sleep(150);
    }
  };
  if (
    await locator
      .focus({ timeout: 1_000 })
      .then(() => true)
      .catch(() => false)
  ) {
    await page.keyboard.press('Enter');
    if (await gone()) return 'keyboard';
  }
  if (
    (await locator
      .click({ timeout: 2_000 })
      .then(() => true)
      .catch(() => false)) &&
    (await gone())
  ) {
    return 'click';
  }
  return 'still open';
}
