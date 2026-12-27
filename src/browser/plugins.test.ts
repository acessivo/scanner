import { chromium } from 'playwright';
import { describe, expect, it } from 'vitest';

import { ScanError, UsageError } from '../errors.js';
import {
  checkPluginNames,
  STEALTH_EVASIONS_LEFT_OUT,
  versionInRange,
  withPlugins,
} from './plugins.js';
import type { ModuleLoader } from './plugins.js';

/** A fake playwright-extra and plugins, recording what was used. */
function fakes(versions: Record<string, string> = {}) {
  const used: { name?: string; enabledEvasions?: Set<string> }[] = [];
  const modules: Record<string, unknown> = {
    'playwright-extra': {
      addExtra: (launcher: object) =>
        Object.assign(Object.create(launcher) as object, { use: (p: never) => used.push(p) }),
    },
    'puppeteer-extra-plugin-stealth': () => ({
      name: 'stealth',
      enabledEvasions: new Set(['navigator.webdriver', ...STEALTH_EVASIONS_LEFT_OUT]),
    }),
    'puppeteer-extra-plugin-adblocker': { default: () => ({ name: 'adblocker' }) },
    'not-a-plugin': { something: 1 },
  };
  const defaults: Record<string, string> = {
    'playwright-extra': '4.3.6',
    'puppeteer-extra-plugin-stealth': '2.11.2',
  };
  const loader: ModuleLoader = (name) =>
    name in modules
      ? { module: modules[name], version: versions[name] ?? defaults[name] ?? '1.0.0' }
      : undefined;
  return { used, loader };
}

describe('browser plugins', () => {
  it('loads stealth without the evasions that would replace the user agent and languages', () => {
    const { used, loader } = fakes();
    const r = withPlugins(chromium, { stealth: true, plugins: [] }, loader);
    expect(r.plugins).toEqual([
      { name: 'playwright-extra', version: '4.3.6' },
      { name: 'puppeteer-extra-plugin-stealth', version: '2.11.2' },
    ]);
    expect([...(used[0]?.enabledEvasions ?? [])]).toEqual(['navigator.webdriver']);
  });

  it('loads other plugins by package name, from CommonJS or ES modules', () => {
    const { used, loader } = fakes();
    const r = withPlugins(
      chromium,
      { stealth: false, plugins: ['puppeteer-extra-plugin-adblocker'] },
      loader,
    );
    expect(used.map((p) => p.name)).toEqual(['adblocker']);
    expect(r.plugins.map((p) => p.name)).toEqual([
      'playwright-extra',
      'puppeteer-extra-plugin-adblocker',
    ]);
  });

  it('stops with the install command when a package is missing', () => {
    const { loader } = fakes();
    expect(() => withPlugins(chromium, { stealth: true, plugins: [] }, () => undefined)).toThrow(
      'install it with: npm install playwright-extra puppeteer-extra-plugin-stealth',
    );
    expect(() =>
      withPlugins(chromium, { stealth: false, plugins: ['puppeteer-extra-plugin-x'] }, loader),
    ).toThrow(ScanError);
  });

  it('stops when an installed version was not tested with this Playwright', () => {
    const { loader } = fakes({ 'playwright-extra': '4.4.1' });
    expect(() => withPlugins(chromium, { stealth: true, plugins: [] }, loader)).toThrow(
      /playwright-extra 4\.4\.1 is not supported.*npm install playwright-extra@4\.3\.6/,
    );
  });

  it('stops when a package is not a plugin factory', () => {
    const { loader } = fakes();
    expect(() =>
      withPlugins(chromium, { stealth: false, plugins: ['not-a-plugin'] }, loader),
    ).toThrow(/does not export a plugin factory/);
  });

  it('refuses CAPTCHA solving plugins and names that are not packages', () => {
    for (const name of [
      '@extra/recaptcha',
      'puppeteer-extra-plugin-recaptcha',
      '2captcha-solver',
    ]) {
      expect(() => {
        checkPluginNames([name]);
      }, name).toThrow(UsageError);
    }
    expect(() => {
      checkPluginNames(['../evil.js']);
    }).toThrow(/Not a package name/);
    expect(() => {
      checkPluginNames(['playwright-extra']);
    }).toThrow(/not a plugin/);
    expect(() => {
      checkPluginNames(['@scope/plugin', 'puppeteer-extra-plugin-adblocker']);
    }).not.toThrow();
  });

  it('compares versions', () => {
    expect(versionInRange('4.3.6', '4.3.6', '4.4.0')).toBe(true);
    expect(versionInRange('4.3.9', '4.3.6', '4.4.0')).toBe(true);
    expect(versionInRange('4.3.5', '4.3.6', '4.4.0')).toBe(false);
    expect(versionInRange('4.4.0', '4.3.6', '4.4.0')).toBe(false);
    expect(versionInRange('4.3.6-beta.1', '4.3.6', '4.4.0')).toBe(true);
  });
});
