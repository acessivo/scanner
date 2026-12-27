// Optional browser plugins through playwright-extra (SCANNER.md section 5,
// "Optional plugins"). The packages are optional peer dependencies: they
// are loaded only when asked for, from the project running the scanner or
// from the scanner's own installation.

import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import type { BrowserType } from 'playwright';

import { ScanError, UsageError } from '../errors.js';

export const PLAYWRIGHT_EXTRA = 'playwright-extra';
export const STEALTH_PLUGIN = 'puppeteer-extra-plugin-stealth';

/**
 * Versions tested with the pinned Playwright version, as [lowest, below]:
 * playwright-extra patches Playwright's internals, so other versions are
 * refused rather than run half-working.
 */
export const SUPPORTED_VERSIONS: Record<string, [string, string]> = {
  [PLAYWRIGHT_EXTRA]: ['4.3.6', '4.4.0'],
  [STEALTH_PLUGIN]: ['2.11.2', '2.12.0'],
};

/**
 * Stealth evasions the scanner leaves out: it sets the user agent, client
 * hints and languages itself, consistently, and the stealth versions would
 * replace them (dropping the AcessivoScanner name and the --locale choice).
 */
export const STEALTH_EVASIONS_LEFT_OUT = ['user-agent-override', 'navigator.languages'];

/** Plugins that solve CAPTCHAs or other challenges; the scanner never solves them. */
const REFUSED = /captcha|anticaptcha|capsolver|capmonster|turnstile-solver|challenge-solver/i;

export interface PluginInfo {
  name: string;
  version: string;
}

/** Loads a CommonJS or ES module by package name; the loader can be replaced in tests. */
export type ModuleLoader = (name: string) => { module: unknown; version: string } | undefined;

function packageVersion(resolved: string, name: string): string {
  for (let dir = dirname(resolved); dir !== dirname(dir); dir = dirname(dir)) {
    const file = join(dir, 'package.json');
    if (!existsSync(file)) continue;
    const pkg = JSON.parse(readFileSync(file, 'utf8')) as { name?: string; version?: string };
    if (pkg.name === name) return pkg.version ?? '0.0.0';
  }
  return '0.0.0';
}

/** Looks in the current project first, then next to the scanner. */
export const defaultLoader: ModuleLoader = (name) => {
  for (const base of [join(process.cwd(), 'noop.js'), import.meta.url]) {
    const require = createRequire(base);
    let resolved: string;
    try {
      resolved = require.resolve(name);
    } catch {
      continue;
    }
    return { module: require(resolved) as unknown, version: packageVersion(resolved, name) };
  }
  return undefined;
};

function parts(version: string): number[] {
  return (version.split('-')[0] ?? '').split('.').map((n) => Number.parseInt(n, 10) || 0);
}

/** Whether version is at least low and below high (major.minor.patch, pre-releases ignored). */
export function versionInRange(version: string, low: string, high: string): boolean {
  const cmp = (a: number[], b: number[]): number => {
    for (let i = 0; i < 3; i++) {
      const d = (a[i] ?? 0) - (b[i] ?? 0);
      if (d !== 0) return d;
    }
    return 0;
  };
  const v = parts(version);
  return cmp(v, parts(low)) >= 0 && cmp(v, parts(high)) < 0;
}

/** Checks plugin names before anything starts. */
export function checkPluginNames(names: string[]): void {
  for (const name of names) {
    if (REFUSED.test(name)) {
      throw new UsageError(
        `The plugin ${name} solves CAPTCHAs or challenges. The scanner never solves them: ask the site owner to allow the AcessivoScanner user agent instead.`,
      );
    }
    if (!/^(@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/i.test(name)) {
      throw new UsageError(`Not a package name: ${name}. Give the plugin's npm package name.`);
    }
    if (name === PLAYWRIGHT_EXTRA) {
      throw new UsageError(`${PLAYWRIGHT_EXTRA} is not a plugin; name the plugins it should load.`);
    }
  }
}

function load(
  loader: ModuleLoader,
  name: string,
  all: string[],
): { module: unknown; version: string } {
  const found = loader(name);
  if (!found) {
    throw new ScanError(
      `${name} is not installed. It is an optional package; install it with: npm install ${all.join(' ')}`,
    );
  }
  const range = SUPPORTED_VERSIONS[name];
  if (range && !versionInRange(found.version, range[0], range[1])) {
    throw new ScanError(
      `${name} ${found.version} is not supported by this version of the scanner, which was tested with versions from ${range[0]} and below ${range[1]}. Install a supported one with: npm install ${name}@${range[0]}`,
    );
  }
  return found;
}

/** A default export or the module itself, for CommonJS and ES modules alike. */
function exported(module: unknown): unknown {
  if (module && typeof module === 'object' && 'default' in module) return module.default;
  return module;
}

interface ExtraPlugin {
  name?: string;
  enabledEvasions?: Set<string>;
}

interface ExtraLauncher {
  use: (plugin: unknown) => unknown;
}

/**
 * Wraps the Playwright launcher with playwright-extra and the plugins asked
 * for. Stops with the install command when a package is missing, and with
 * the supported versions when one does not match.
 */
export function withPlugins<T extends BrowserType>(
  launcher: T,
  options: { stealth: boolean; plugins: string[] },
  loader: ModuleLoader = defaultLoader,
): { launcher: T; plugins: PluginInfo[] } {
  checkPluginNames(options.plugins);
  const names = [...(options.stealth ? [STEALTH_PLUGIN] : []), ...options.plugins].filter(
    (n, i, list) => list.indexOf(n) === i,
  );
  const install = [PLAYWRIGHT_EXTRA, ...names];
  const extra = load(loader, PLAYWRIGHT_EXTRA, install);
  type AddExtra = (l: T) => T & ExtraLauncher;
  const mod = extra.module as { addExtra?: AddExtra; default?: { addExtra?: AddExtra } };
  const addExtra = mod.addExtra ?? mod.default?.addExtra;
  if (typeof addExtra !== 'function') {
    throw new ScanError(`${PLAYWRIGHT_EXTRA} ${extra.version} has no addExtra function.`);
  }
  const wrapped = addExtra(launcher);
  const plugins: PluginInfo[] = [{ name: PLAYWRIGHT_EXTRA, version: extra.version }];
  for (const name of names) {
    const found = load(loader, name, install);
    const factory = exported(found.module);
    if (typeof factory !== 'function') {
      throw new ScanError(
        `${name} does not export a plugin factory function, so it cannot be loaded as a playwright-extra plugin.`,
      );
    }
    const plugin = (factory as () => ExtraPlugin)();
    if (name === STEALTH_PLUGIN) {
      for (const evasion of STEALTH_EVASIONS_LEFT_OUT) plugin.enabledEvasions?.delete(evasion);
    }
    wrapped.use(plugin);
    plugins.push({ name, version: found.version });
  }
  return { launcher: wrapped, plugins };
}
