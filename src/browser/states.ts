import { devices } from 'playwright';
import type { BrowserContextOptions } from 'playwright';

import { UsageError } from '../errors.js';
import { STATE_NAMES } from '../model/types.js';
import type { ScannerStateName, StateInfo, Viewport } from '../model/types.js';

/** The extra states, scanned besides desktop. */
export const EXTRA_STATES = STATE_NAMES.filter((s) => s !== 'desktop');
export type ExtraState = (typeof EXTRA_STATES)[number];

/** Extra states scanned when none are chosen (SCANNER.md section 5). */
export const DEFAULT_STATES: readonly ExtraState[] = ['mobile'];

/** The Android phone emulated by the mobile state. */
export const MOBILE_DEVICE = 'Pixel 7';

export function isExtraState(name: string): name is ExtraState {
  return (EXTRA_STATES as readonly string[]).includes(name);
}

/** Every state to scan, desktop first, in a fixed order, without repeats. */
export function statesToScan(extra: readonly string[]): ScannerStateName[] {
  const unknown = extra.filter((s) => s !== 'desktop' && !isExtraState(s));
  if (unknown.length > 0) {
    throw new UsageError(
      `Unknown state: ${unknown.join(', ')}. States are ${EXTRA_STATES.join(', ')}.`,
    );
  }
  return STATE_NAMES.filter((s) => s === 'desktop' || extra.includes(s));
}

/**
 * The desktop user agent: the browser's own, with "HeadlessChrome" replaced
 * by "Chrome" as a visible browser sends it, and the scanner's name added.
 */
export function desktopUserAgent(browserUserAgent: string, suffix: string): string {
  return `${browserUserAgent.replace(/HeadlessChrome\//, 'Chrome/')} ${suffix}`;
}

/**
 * The mobile user agent: the emulated phone's, with the Chrome version the
 * desktop user agent gives (Chrome sends only the major version, as
 * 161.0.0.0), so the two never contradict each other.
 */
export function mobileUserAgent(desktop: string, suffix: string): string {
  const phone = devices[MOBILE_DEVICE].userAgent;
  const version = /(?:Headless)?Chrome\/([\d.]+)/.exec(desktop)?.[1];
  return `${version ? phone.replace(/Chrome\/[\d.]+/, `Chrome/${version}`) : phone} ${suffix}`;
}

/**
 * How the browser is set up for each state. A user agent given by the user
 * replaces the default in every state.
 */
export function stateInfo(
  name: ScannerStateName,
  desktop: { viewport: Viewport; userAgent: string },
  mobile: { userAgent: string },
): StateInfo {
  const base: StateInfo = {
    name,
    viewport: { ...desktop.viewport },
    screen: { ...desktop.viewport },
    deviceScaleFactor: 1,
    isMobile: false,
    hasTouch: false,
    colorScheme: 'light',
    reducedMotion: 'no-preference',
    forcedColors: 'none',
    userAgent: desktop.userAgent,
  };
  switch (name) {
    case 'desktop':
      return base;
    case 'mobile': {
      const d = devices[MOBILE_DEVICE];
      return {
        ...base,
        device: MOBILE_DEVICE,
        viewport: { ...d.viewport },
        // Playwright's descriptors have a screen size, missing from their type.
        screen: { ...((d as { screen?: Viewport }).screen ?? d.viewport) },
        deviceScaleFactor: d.deviceScaleFactor,
        isMobile: d.isMobile,
        hasTouch: d.hasTouch,
        userAgent: mobile.userAgent,
      };
    }
    case 'dark':
      return { ...base, colorScheme: 'dark' };
    case 'reduced-motion':
      return { ...base, reducedMotion: 'reduce' };
    case 'forced-colors':
      return { ...base, forcedColors: 'active' };
  }
}

/** Playwright context options for a state. */
export function contextOptions(
  state: StateInfo,
  env: { locale: string; timezone: string },
): BrowserContextOptions {
  return {
    viewport: state.viewport,
    screen: state.screen,
    locale: env.locale,
    timezoneId: env.timezone,
    deviceScaleFactor: state.deviceScaleFactor,
    isMobile: state.isMobile,
    hasTouch: state.hasTouch,
    colorScheme: state.colorScheme,
    reducedMotion: state.reducedMotion,
    forcedColors: state.forcedColors,
    userAgent: state.userAgent,
  };
}
