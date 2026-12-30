import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';

import { CONSENT_MODES } from '../browser/consent.js';
import { EXTRA_STATES, isExtraState } from '../browser/states.js';
import type { ExtraState } from '../browser/states.js';
import { profile, profilesData } from '../data/profiles.js';
import { isWcagLevel, isWcagVersion } from '../data/wcag.js';
import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import { UsageError } from '../errors.js';
import { IMPACTS } from '../model/types.js';
import type { ConsentMode, Impact, Viewport } from '../model/types.js';
import { REPORT_FORMATS } from '../reports/index.js';
import type { ReportFormat } from '../reports/index.js';

export interface ScanCommand {
  command: 'scan';
  urls: string[];
  depth?: number;
  maxPages?: number;
  allowManyPages: boolean;
  include: string[];
  exclude: string[];
  sitemaps: string[];
  ignoreRobots: boolean;
  yes: boolean;
  seed?: number;
  /** Profiles asked for with --profile; absent for the default. */
  profiles?: string[];
  /** Asked for with --wcag; absent for the default. */
  wcagVersion?: WcagVersion;
  /** Asked for with --level; absent for the default. */
  level?: WcagLevel;
  bestPractices: boolean;
  out?: string;
  outBase?: string;
  formats: ReportFormat[];
  failOn?: Impact;
  /** Path of an earlier results.json to compare with. */
  baseline?: string;
  concurrency?: number;
  delayMs?: number;
  timeoutMs?: number;
  waitMs?: number;
  viewport?: Viewport;
  /** Extra states besides desktop; absent for the default. */
  states?: ExtraState[];
  userAgent?: string;
  locale?: string;
  timezone?: string;
  browserChannel?: string;
  headed: boolean;
  /** Rule engines; absent for the default. */
  engines?: string[];
  stealth: boolean;
  browserPlugins: string[];
  scroll: boolean;
  consent: ConsentMode;
  consentSelector?: string;
  dismiss: string[];
  screenshots: boolean;
  /** Write the manual audit guidelines; false with --no-manual. */
  manual: boolean;
  json: boolean;
  quiet: boolean;
}

export interface CompareCommand {
  command: 'compare';
  /** Path of the earlier results.json. */
  baseline: string;
  /** Path of the later results.json. */
  current: string;
  failOn?: Impact;
  json: boolean;
}

/**
 * The report command: writes reports again from a results.json, or the
 * manual audit report from an audit.json (SCANNER.md section 9).
 */
export interface ReportCommand {
  command: 'report';
  /** Path of a results.json or an audit.json. */
  file: string;
  /** The folder to write to; the file's own folder when absent. */
  out?: string;
  /** Formats asked for with --formats, checked once the kind of file is known. */
  formats?: string[];
  /** Write the manual audit guidelines, for a results.json; false with --no-manual. */
  manual: boolean;
  json: boolean;
}

/**
 * The pages command: lists the pages a scan with the same options would
 * choose, and why, without scanning them (SCANNER.md section 9).
 */
export interface PagesCommand {
  command: 'pages';
  urls: string[];
  depth?: number;
  maxPages?: number;
  allowManyPages: boolean;
  include: string[];
  exclude: string[];
  sitemaps: string[];
  ignoreRobots: boolean;
  yes: boolean;
  seed?: number;
  userAgent?: string;
  locale?: string;
  timeoutMs?: number;
  concurrency?: number;
  delayMs?: number;
  browserChannel?: string;
  /** File to write the list to, instead of standard output. */
  out?: string;
  json: boolean;
}

/** The profiles or standards command: lists them with their sources. */
export interface ListCommand {
  command: 'profiles' | 'standards';
  json: boolean;
}

export type Command =
  | ScanCommand
  | CompareCommand
  | ReportCommand
  | PagesCommand
  | ListCommand
  | { command: 'help'; topic?: string }
  | { command: 'version'; json: boolean };

const SCAN_OPTIONS = {
  profile: { type: 'string', multiple: true },
  wcag: { type: 'string' },
  level: { type: 'string' },
  'best-practices': { type: 'boolean', default: false },
  'urls-file': { type: 'string' },
  depth: { type: 'string' },
  'max-pages': { type: 'string' },
  'allow-many-pages': { type: 'boolean', default: false },
  include: { type: 'string', multiple: true },
  exclude: { type: 'string', multiple: true },
  sitemap: { type: 'string', multiple: true },
  'ignore-robots': { type: 'boolean', default: false },
  yes: { type: 'boolean', short: 'y', default: false },
  seed: { type: 'string' },
  out: { type: 'string' },
  'out-base': { type: 'string' },
  formats: { type: 'string' },
  'fail-on': { type: 'string' },
  baseline: { type: 'string' },
  concurrency: { type: 'string' },
  delay: { type: 'string' },
  timeout: { type: 'string' },
  wait: { type: 'string' },
  viewport: { type: 'string' },
  states: { type: 'string' },
  'user-agent': { type: 'string' },
  locale: { type: 'string' },
  timezone: { type: 'string' },
  'browser-channel': { type: 'string' },
  headed: { type: 'boolean', default: false },
  engines: { type: 'string' },
  stealth: { type: 'boolean', default: false },
  'browser-plugin': { type: 'string', multiple: true },
  'no-scroll': { type: 'boolean', default: false },
  consent: { type: 'string', default: 'reject' },
  'consent-selector': { type: 'string' },
  dismiss: { type: 'string', multiple: true },
  'no-screenshots': { type: 'boolean', default: false },
  'no-manual': { type: 'boolean', default: false },
  json: { type: 'boolean', default: false },
  quiet: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

function wholeNumber(name: string, value: string | undefined, min: number): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value) || Number(value) < min) {
    throw new UsageError(
      `--${name} must be a whole number of at least ${String(min)}, not "${value}".`,
    );
  }
  return Number(value);
}

/** Seconds, with decimals allowed, to milliseconds. */
function seconds(name: string, value: string | undefined, min: number): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+(\.\d+)?$/.test(value) || Number(value) < min) {
    throw new UsageError(
      `--${name} must be a number of seconds of at least ${String(min)}, not "${value}".`,
    );
  }
  return Math.round(Number(value) * 1000);
}

/** Reads a file of URLs: one per line; blank lines and lines starting with # are skipped. */
export async function readUrlsFile(path: string): Promise<string[]> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new UsageError(`Could not read the URLs file: ${path}`);
  }
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'));
}

/**
 * The start URLs: those on the command line and those in --urls-file.
 * listOnly when only a file was given: its URLs are scanned as a list.
 */
async function startUrls(
  positionals: string[],
  urlsFile: string | undefined,
): Promise<{ urls: string[]; listOnly: boolean }> {
  const urls = [...positionals];
  // URLs typed on the command line are start pages to follow links from;
  // a file of URLs alone is a list to scan as it is.
  const listOnly = urls.length === 0;
  if (urlsFile !== undefined) urls.push(...(await readUrlsFile(urlsFile)));
  if (urls.length === 0) {
    throw new UsageError('Give at least one URL to scan, or a file of URLs with --urls-file.');
  }
  return { urls, listOnly };
}

function parseSeed(value: string | undefined): number | undefined {
  const seed = wholeNumber('seed', value, 0);
  if (seed !== undefined && seed >= 2 ** 32) {
    throw new UsageError(
      `--seed must be a whole number from 0 to 4294967295, not "${String(value)}".`,
    );
  }
  return seed;
}

/** Leaves out the entries whose value is undefined. */
function defined<T extends object>(values: Record<string, unknown>): Partial<T> {
  return Object.fromEntries(
    Object.entries(values).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}

function parseError(err: unknown): never {
  const message = err instanceof Error ? err.message : String(err);
  throw new UsageError(message.replace(/\. To specify a positional argument.*$/s, '.'));
}

function parseFailOn(value: string | undefined): Impact | undefined {
  if (value === undefined) return undefined;
  const failOn = IMPACTS.find((i) => i === value.toLowerCase());
  if (!failOn) {
    throw new UsageError(`--fail-on must be one of ${IMPACTS.join(', ')}, not "${value}".`);
  }
  return failOn;
}

const COMPARE_OPTIONS = {
  'fail-on': { type: 'string' },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

function parseCompare(args: string[]): Command {
  let parsed;
  try {
    parsed = parseArgs({ args, options: COMPARE_OPTIONS, allowPositionals: true, strict: true });
  } catch (err) {
    parseError(err);
  }
  const v = parsed.values;
  if (v.help) return { command: 'help', topic: 'compare' };
  const [baseline, current, ...extra] = parsed.positionals;
  if (baseline === undefined || current === undefined || extra.length > 0) {
    throw new UsageError(
      'compare takes two results.json files: the earlier scan, then the later one.',
    );
  }
  const failOn = parseFailOn(v['fail-on']);
  return { command: 'compare', baseline, current, json: v.json, ...(failOn ? { failOn } : {}) };
}

const REPORT_OPTIONS = {
  out: { type: 'string' },
  formats: { type: 'string' },
  'no-manual': { type: 'boolean', default: false },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

function parseReport(args: string[]): Command {
  let parsed;
  try {
    parsed = parseArgs({ args, options: REPORT_OPTIONS, allowPositionals: true, strict: true });
  } catch (err) {
    parseError(err);
  }
  const v = parsed.values;
  if (v.help) return { command: 'help', topic: 'report' };
  const [file, ...extra] = parsed.positionals;
  if (file === undefined || extra.length > 0) {
    throw new UsageError('report takes one file: a results.json or an audit.json.');
  }
  const formats =
    v.formats === undefined
      ? undefined
      : v.formats
          .split(',')
          .map((f) => f.trim().toLowerCase())
          .filter((f) => f !== '');
  if (formats?.length === 0) throw new UsageError('--formats needs at least one format.');
  return {
    command: 'report',
    file,
    ...(v.out !== undefined ? { out: v.out } : {}),
    ...(formats ? { formats } : {}),
    manual: !v['no-manual'],
    json: v.json,
  };
}

const LIST_OPTIONS = {
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

function parseList(command: 'profiles' | 'standards', args: string[]): Command {
  let parsed;
  try {
    parsed = parseArgs({ args, options: LIST_OPTIONS, allowPositionals: false, strict: true });
  } catch (err) {
    parseError(err);
  }
  if (parsed.values.help) return { command: 'help', topic: command };
  return { command, json: parsed.values.json };
}

export async function parseCommand(argv: string[]): Promise<Command> {
  const [first, ...rest] = argv;
  if (first === undefined || first === '--help' || first === '-h' || first === 'help') {
    return { command: 'help', ...(rest[0] ? { topic: rest[0] } : {}) };
  }
  if (first === '--version' || first === '-v' || first === 'version') {
    return { command: 'version', json: rest.includes('--json') };
  }
  if (first === 'compare') return parseCompare(rest);
  if (first === 'report') return parseReport(rest);
  if (first === 'pages') return parsePages(rest);
  if (first === 'profiles' || first === 'standards') return parseList(first, rest);
  if (first !== 'scan') {
    throw new UsageError(
      `Unknown command: ${first}. Run acessivo-scanner --help for the list of commands.`,
    );
  }

  let parsed;
  try {
    parsed = parseArgs({ args: rest, options: SCAN_OPTIONS, allowPositionals: true, strict: true });
  } catch (err) {
    parseError(err);
  }
  const v = parsed.values;
  if (v.help) return { command: 'help', topic: 'scan' };

  const { urls, listOnly } = await startUrls(parsed.positionals, v['urls-file']);

  if (v.wcag !== undefined && !isWcagVersion(v.wcag)) {
    throw new UsageError(`--wcag must be 2.0, 2.1 or 2.2, not "${v.wcag}".`);
  }
  const level = v.level?.toUpperCase();
  if (level !== undefined && !isWcagLevel(level)) {
    throw new UsageError(`--level must be A, AA or AAA, not "${String(v.level)}".`);
  }
  let profiles: string[] | undefined;
  if (v.profile !== undefined) {
    profiles = v.profile
      .flatMap((p) => p.split(','))
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean);
    const unknown = profiles.filter((p) => !profile(p));
    if (unknown.length > 0 || profiles.length === 0) {
      throw new UsageError(
        `--profile takes a comma separated list of ${profilesData()
          .profiles.map((p) => p.id)
          .join(', ')}; unknown: ${unknown.join(', ') || 'none given'}.`,
      );
    }
  }

  let formats: ReportFormat[] = [...REPORT_FORMATS];
  if (v.formats !== undefined) {
    const asked = v.formats
      .split(',')
      .map((f) => f.trim().toLowerCase())
      .filter(Boolean);
    const unknown = asked.filter((f) => !(REPORT_FORMATS as readonly string[]).includes(f));
    if (unknown.length > 0 || asked.length === 0) {
      throw new UsageError(
        `--formats takes a comma separated list of ${REPORT_FORMATS.join(', ')}; unknown: ${unknown.join(', ') || 'none given'}.`,
      );
    }
    formats = REPORT_FORMATS.filter((f) => asked.includes(f));
  }

  const failOn = parseFailOn(v['fail-on']);

  let viewport: Viewport | undefined;
  if (v.viewport !== undefined) {
    const m = /^(\d+)x(\d+)$/i.exec(v.viewport);
    if (!m || Number(m[1]) < 1 || Number(m[2]) < 1) {
      throw new UsageError(
        `--viewport must be width x height in CSS pixels, such as 1280x800, not "${v.viewport}".`,
      );
    }
    viewport = { width: Number(m[1]), height: Number(m[2]) };
  }

  let states: ExtraState[] | undefined;
  if (v.states !== undefined) {
    const asked = v.states
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (asked.length === 1 && asked[0] === 'none') states = [];
    else if (asked.length === 1 && asked[0] === 'all') states = [...EXTRA_STATES];
    else {
      const unknown = asked.filter((s) => s !== 'desktop' && !isExtraState(s));
      if (unknown.length > 0 || asked.length === 0) {
        throw new UsageError(
          `--states takes a comma separated list of ${EXTRA_STATES.join(', ')}, or all or none; unknown: ${unknown.join(', ') || 'none given'}.`,
        );
      }
      states = EXTRA_STATES.filter((s) => asked.includes(s));
    }
  }

  const consent = CONSENT_MODES.find((m) => m === v.consent.toLowerCase());
  if (!consent) {
    throw new UsageError(
      `--consent must be one of ${CONSENT_MODES.join(', ')}, not "${v.consent}".`,
    );
  }

  if (v.out !== undefined && v['out-base'] !== undefined) {
    throw new UsageError('Use either --out or --out-base, not both.');
  }

  const seed = parseSeed(v.seed);
  const optional = {
    profiles,
    wcagVersion: v.wcag,
    level,
    depth: wholeNumber('depth', v.depth, 0) ?? (listOnly ? 0 : undefined),
    maxPages: wholeNumber('max-pages', v['max-pages'], 1),
    seed,
    out: v.out,
    outBase: v['out-base'],
    failOn,
    baseline: v.baseline,
    concurrency: wholeNumber('concurrency', v.concurrency, 1),
    delayMs: seconds('delay', v.delay, 0),
    timeoutMs: seconds('timeout', v.timeout, 1),
    waitMs: seconds('wait', v.wait, 0),
    viewport,
    states,
    userAgent: v['user-agent'],
    locale: v.locale,
    timezone: v.timezone,
    browserChannel: v['browser-channel'],
    engines: v.engines
      ?.split(',')
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean),
    consentSelector: v['consent-selector'],
  };
  return {
    command: 'scan',
    urls,
    allowManyPages: v['allow-many-pages'],
    include: v.include ?? [],
    exclude: v.exclude ?? [],
    sitemaps: v.sitemap ?? [],
    ignoreRobots: v['ignore-robots'],
    yes: v.yes,
    bestPractices: v['best-practices'],
    formats,
    screenshots: !v['no-screenshots'],
    manual: !v['no-manual'],
    headed: v.headed,
    stealth: v.stealth,
    browserPlugins: v['browser-plugin'] ?? [],
    scroll: !v['no-scroll'],
    consent,
    dismiss: v.dismiss ?? [],
    json: v.json,
    quiet: v.quiet,
    ...defined<ScanCommand>(optional),
  };
}

const PAGES_OPTIONS = {
  'urls-file': { type: 'string' },
  depth: { type: 'string' },
  'max-pages': { type: 'string' },
  'allow-many-pages': { type: 'boolean', default: false },
  include: { type: 'string', multiple: true },
  exclude: { type: 'string', multiple: true },
  sitemap: { type: 'string', multiple: true },
  'ignore-robots': { type: 'boolean', default: false },
  yes: { type: 'boolean', short: 'y', default: false },
  seed: { type: 'string' },
  'user-agent': { type: 'string' },
  locale: { type: 'string' },
  timeout: { type: 'string' },
  concurrency: { type: 'string' },
  delay: { type: 'string' },
  'browser-channel': { type: 'string' },
  out: { type: 'string' },
  json: { type: 'boolean', default: false },
  help: { type: 'boolean', short: 'h', default: false },
} as const;

async function parsePages(args: string[]): Promise<Command> {
  let parsed;
  try {
    parsed = parseArgs({ args, options: PAGES_OPTIONS, allowPositionals: true, strict: true });
  } catch (err) {
    parseError(err);
  }
  const v = parsed.values;
  if (v.help) return { command: 'help', topic: 'pages' };
  const { urls, listOnly } = await startUrls(parsed.positionals, v['urls-file']);
  if (v.out === '') throw new UsageError('--out needs a file name.');
  return {
    command: 'pages',
    urls,
    allowManyPages: v['allow-many-pages'],
    include: v.include ?? [],
    exclude: v.exclude ?? [],
    sitemaps: v.sitemap ?? [],
    ignoreRobots: v['ignore-robots'],
    yes: v.yes,
    json: v.json,
    ...defined<PagesCommand>({
      depth: wholeNumber('depth', v.depth, 0) ?? (listOnly ? 0 : undefined),
      maxPages: wholeNumber('max-pages', v['max-pages'], 1),
      seed: parseSeed(v.seed),
      userAgent: v['user-agent'],
      locale: v.locale,
      timeoutMs: seconds('timeout', v.timeout, 1),
      concurrency: wholeNumber('concurrency', v.concurrency, 1),
      delayMs: seconds('delay', v.delay, 0),
      browserChannel: v['browser-channel'],
      out: v.out,
    }),
  };
}
