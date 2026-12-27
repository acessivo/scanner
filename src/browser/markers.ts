// Pages covered by a pop-up, and pages behind a gate (SCANNER.md section 5,
// "Other pop-ups"). A covered page is still audited; a page behind an age
// gate, a paywall or a sign-in wall is not, and the gate is never answered.

import type { Page } from 'playwright';

import { readDataFile } from '../data/load.js';
import type { CoveredMarker, GateKind } from '../model/types.js';
import { runInPage } from './consent-page.js';
import { COVERED, GATE } from './markers-page.js';

export interface GateData {
  title: string;
  lastReviewed: string;
  sources: string[];
  /** Path segments of sign-in pages, lower case, with or without an extension. */
  signInPaths: string[];
  /** Hosts of identity providers. */
  signInHosts: string[];
  /** Host name starts of sign-in services, such as "login.". */
  signInHostPrefixes: string[];
  /** Phrases by language: age gates and paywalls. */
  words: Record<string, { age: string[]; paywall: string[] }>;
}

let cached: GateData | undefined;

export function gateData(): GateData {
  cached ??= readDataFile('gates.json') as GateData;
  return cached;
}

/** A page behind an age gate, a paywall or a sign-in wall; it is not audited. */
export class GatedError extends Error {
  override name = 'GatedError';
  constructor(
    readonly gate: GateKind,
    message: string,
  ) {
    super(message);
  }
}

/** Why a page that asks for HTTP authentication is behind a gate. */
export const HTTP_AUTH_REASON =
  'the server asked for a user name and password (HTTP status 401, HTTP authentication)';

/** Least share of the viewport a pop-up must cover to mark the page. */
export const COVERED_SHARE = 0.5;

const GATE_NAMES: Record<GateKind, string> = {
  age: 'an age gate',
  paywall: 'a paywall',
  'sign-in': 'a sign-in wall',
};

function segments(url: URL): string[] {
  return url.pathname
    .toLowerCase()
    .split('/')
    .filter(Boolean)
    .map((s) => s.replace(/\.(php|html?|aspx?|jsp)$/, ''));
}

/** Whether the URL looks like a sign-in page or an identity provider. */
export function isSignInUrl(url: URL, data: GateData = gateData()): boolean {
  const host = url.hostname.toLowerCase();
  if (data.signInHosts.includes(host)) return true;
  if (data.signInHostPrefixes.some((p) => host.startsWith(p))) return true;
  const paths = new Set(data.signInPaths.map((p) => p.replace(/\.(php|html?|aspx?|jsp)$/, '')));
  return segments(url).some((s) => paths.has(s));
}

/**
 * Why loading `requested` ended behind a sign-in wall, from the HTTP status
 * and where the page was sent, or undefined. A page that is itself a
 * sign-in page is not a wall, and neither is being sent to one from a page
 * sampled as the sign-in page (such as /account): the page it lands on is
 * the sign-in page, and is audited.
 */
export function signInReason(
  requested: string,
  final: string,
  status: number | undefined,
  options: { signInPage?: boolean; data?: GateData } = {},
): string | undefined {
  const data = options.data ?? gateData();
  if (status === 401) return 'the server asked for sign-in (HTTP status 401)';
  if (options.signInPage) return undefined;
  let from: URL;
  let to: URL;
  try {
    from = new URL(requested);
    to = new URL(final);
  } catch {
    return undefined;
  }
  if (from.origin === to.origin && from.pathname === to.pathname) return undefined;
  if (isSignInUrl(from, data) || !isSignInUrl(to, data)) return undefined;
  return `the page sent the scanner to a sign-in page (${to.origin}${to.pathname})`;
}

function allWords(data: GateData): { age: string[]; paywall: string[] } {
  const langs = Object.values(data.words);
  return { age: langs.flatMap((l) => l.age), paywall: langs.flatMap((l) => l.paywall) };
}

/** An age gate, a paywall or a sign-in wall showing on the page, or undefined. */
export async function findGate(
  page: Page,
  data: GateData = gateData(),
): Promise<{ gate: GateKind; reason: string; selector: string } | undefined> {
  const found = await runInPage<{ kind: GateKind; phrase?: string; selector: string } | null>(
    page.mainFrame(),
    GATE,
    allWords(data),
  ).catch(() => null);
  if (!found) return undefined;
  const why = found.phrase
    ? `the page shows ${GATE_NAMES[found.kind]} ("${found.phrase}")`
    : `the page shows ${GATE_NAMES[found.kind]} (a password field in a pop-up covering the page)`;
  return { gate: found.kind, reason: why, selector: found.selector };
}

/**
 * A pop-up covering most of the viewport or holding focus, or undefined.
 * `exclude` holds selectors left out, such as a cookie banner left in place.
 */
export async function findCover(
  page: Page,
  exclude: string[],
): Promise<Omit<CoveredMarker, 'screenshot'> | undefined> {
  const found = await runInPage<Omit<CoveredMarker, 'screenshot'> | null>(
    page.mainFrame(),
    COVERED,
    { exclude, minShare: COVERED_SHARE },
  ).catch(() => null);
  return found ?? undefined;
}
