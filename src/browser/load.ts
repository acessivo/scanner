import { setTimeout as sleep } from 'node:timers/promises';

import type { Page } from 'playwright';

/** The parts of the page's document and window used here (the project has no DOM types). */
interface PageGlobals {
  document: {
    title: string;
    querySelector: (selector: string) => unknown;
    scrollingElement: { scrollHeight: number } | null;
    documentElement: { scrollHeight: number };
  };
  scrollY: number;
  innerHeight: number;
  scrollBy: (x: number, y: number) => void;
  scrollTo: (x: number, y: number) => void;
  requestAnimationFrame: (callback: () => void) => number;
}

/** A page the site refused to show the scanner, or a bot challenge. */
export class BlockedError extends Error {
  override name = 'BlockedError';
}

/** HTTP statuses that mean the site refused the request (SCANNER.md section 5). */
const BLOCKED_STATUSES = new Set([403, 429]);

export function blockedStatusReason(status: number | undefined): string | undefined {
  if (status === undefined || !BLOCKED_STATUSES.has(status)) return undefined;
  return status === 429
    ? 'the server answered with HTTP status 429 (too many requests)'
    : 'the server answered with HTTP status 403 (forbidden)';
}

/**
 * Titles of bot challenge pages, lower case, matched at the start of the
 * title. Kept to titles that ordinary pages do not use.
 */
const CHALLENGE_TITLES = [
  'just a moment...',
  'attention required! | cloudflare',
  'checking your browser',
  'verify you are human',
  'are you a robot',
  'pardon our interruption',
  'ddos-guard',
];

/**
 * Elements found only on bot challenge or block pages, with the service
 * they come from. Widgets that also protect ordinary forms (reCAPTCHA,
 * hCaptcha, Cloudflare Turnstile) are left out on purpose.
 */
const CHALLENGE_MARKERS: [string, string][] = [
  [
    '#challenge-form, #challenge-running, #cf-challenge-running, .cf-browser-verification',
    'Cloudflare',
  ],
  ['iframe[src*="captcha-delivery.com"]', 'DataDome'],
  ['#px-captcha', 'HUMAN (PerimeterX)'],
  ['iframe[src*="_Incapsula_Resource"]', 'Imperva'],
  ['#sec-if-cpt-container, #sec-cpt-if', 'Akamai'],
];

/** Why the loaded page looks like a bot challenge, or undefined. */
export async function challengeReason(page: Page): Promise<string | undefined> {
  const found = await page
    .evaluate(
      ([titles, markers]) => {
        const { document } = globalThis as unknown as PageGlobals;
        const title = document.title.trim();
        if (titles.some((t) => title.toLowerCase().startsWith(t))) return { title };
        const marker = markers.find(([selector]) => document.querySelector(selector) !== null);
        return marker ? { service: marker[1] } : undefined;
      },
      [CHALLENGE_TITLES, CHALLENGE_MARKERS] as const,
    )
    .catch(() => undefined);
  if (!found) return undefined;
  return 'title' in found
    ? `the page looks like a bot challenge (title "${found.title}")`
    : `the page looks like a bot challenge from ${found.service}`;
}

/** Most viewport heights scrolled, so endless lists do not scroll forever. */
const MAX_SCROLL_STEPS = 40;
const SCROLL_PAUSE_MS = 120;
/** Time at the end of the page for lazy content to start loading before scrolling back. */
const END_PAUSE_MS = 400;

/**
 * Scrolls down the page one viewport at a time and back to the top, so
 * lazily loaded images and sections are present, then waits for the
 * network to settle.
 */
export async function scrollThrough(page: Page, settleMs: number): Promise<void> {
  await page
    .evaluate(
      async ([steps, pause, endPause]) => {
        const window = globalThis as unknown as PageGlobals;
        const { document } = window;
        const root = document.scrollingElement ?? document.documentElement;
        const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
        // Intersection observers, which most lazy loading uses, only run when
        // a frame is rendered, so wait for two frames as well as the pause;
        // on a busy machine the pause alone can pass before any frame.
        const rendered = () =>
          Promise.race([
            new Promise((resolve) => {
              window.requestAnimationFrame(() => {
                window.requestAnimationFrame(() => {
                  resolve(true);
                });
              });
            }),
            wait(2_000),
          ]);
        for (let i = 0; i < steps; i++) {
          const before = window.scrollY;
          window.scrollBy(0, window.innerHeight);
          await Promise.all([wait(pause), rendered()]);
          const atEnd = window.scrollY + window.innerHeight >= root.scrollHeight - 2;
          if (atEnd || window.scrollY === before) break;
        }
        await Promise.all([wait(endPause), rendered()]);
        window.scrollTo(0, 0);
        await rendered();
      },
      [MAX_SCROLL_STEPS, SCROLL_PAUSE_MS, END_PAUSE_MS] as const,
    )
    .catch(() => undefined);
  await page.waitForLoadState('networkidle', { timeout: settleMs }).catch(() => undefined);
  await sleep(SCROLL_PAUSE_MS);
}
