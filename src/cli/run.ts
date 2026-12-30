import { appendFile, cp, mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';

import { axeVersion } from '../engines/axe.js';
import { ScanError, UsageError } from '../errors.js';
import { EXIT_CODES, exitCodeFor, hasFailingIssue } from '../exit-codes.js';
import { asComparableResults, compare } from '../model/compare.js';
import type { ComparableResults } from '../model/compare.js';
import type { Comparison, PageResult, ScanResults } from '../model/types.js';
import { createOutputDir, DEFAULT_OUTPUT_BASE, useOutputDir } from '../output.js';
import { checkAudit, auditView, hasGaps } from '../model/audit.js';
import type { AuditFile } from '../model/audit-types.js';
import { RESULTS_SCHEMA_VERSION } from '../model/types.js';
import {
  AUDIT_REPORT_FORMATS,
  REPORT_FILES,
  REPORT_FORMATS,
  writeAuditReports,
  writeManual,
  writeReports,
} from '../reports/index.js';
import type { AuditReportFormat, ReportFormat } from '../reports/index.js';
import {
  BLOCKED_ADVICE,
  COVERED_ADVICE,
  ROLE_LABELS,
  coveredText,
  GATED_ADVICE,
  stateLabel,
  statesText,
} from '../reports/text.js';
import { comparisonFacts, fixedText, plural } from '../reports/text.js';
import { DEFAULT_STATES, statesToScan } from '../browser/states.js';
import {
  checkBrowserOptions,
  DEFAULTS,
  discoverPages,
  profileSelection,
  scan,
  validateUrls,
} from '../scan.js';
import type { DiscoverPagesOptions } from '../scan.js';
import { profilesData } from '../data/profiles.js';
import type { ProfileSelection } from '../data/profiles.js';
import { standardsData } from '../data/standards.js';
import type { ScanOptions } from '../scan.js';
import { version } from '../version.js';
import { parseCommand } from './args.js';
import type {
  CompareCommand,
  ListCommand,
  PagesCommand,
  ReportCommand,
  ScanCommand,
} from './args.js';
import { pagesJson, pagesSummary, pagesText } from './pages.js';
import { helpFor } from './help.js';

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** Current time, for the output folder name. */
  now?: () => Date;
  /** Asks a yes or no question; absent when no one can answer (no terminal). */
  confirm?: (question: string) => Promise<boolean>;
}

const ACCEPT_QUESTION =
  'You asked to accept cookie banners. The scanner will give consent on your behalf on every site scanned, and trackers will load. Continue? Type yes or no:';

const STEALTH_QUESTION =
  'You asked to hide signs of automation from the sites scanned (--stealth or --browser-plugin). Do this only for sites you own or are allowed to test, whose bot protection blocks the scanner. Continue? Type yes or no:';
const IGNORE_ROBOTS_QUESTION =
  'You asked to ignore robots.txt. Do this only for sites you own or are allowed to test. Continue? Type yes or no:';

/** Whether a confirmation is needed, the refusal without a terminal, and the question. */
type Confirmation = [needed: boolean, refusal: string, question: string];

const IGNORE_ROBOTS_CONFIRMATION = (needed: boolean): Confirmation => [
  needed,
  '--ignore-robots needs confirmation. Add --yes to confirm that you own the site or are allowed to test it.',
  IGNORE_ROBOTS_QUESTION,
];

/**
 * Asks each needed question unless --yes; without a terminal, a needed
 * confirmation is a usage error. False when one is answered no.
 */
async function confirmAll(list: Confirmation[], yes: boolean, io: Io): Promise<boolean> {
  for (const [needed, refusal, question] of list) {
    if (!needed || yes) continue;
    if (!io.confirm) throw new UsageError(refusal);
    if (!(await io.confirm(question))) return false;
  }
  return true;
}

function playwrightVersion(): string {
  const require = createRequire(import.meta.url);
  return (require('playwright/package.json') as { version: string }).version;
}

/** A path as typed in the terminal: relative to the working folder when shorter. */
function shown(path: string): string {
  const rel = relative(process.cwd(), path);
  return rel !== '' && !rel.startsWith('..') && rel.length < path.length ? rel : path;
}

export function pageLine(page: PageResult, total: number): string {
  const head = `Page ${String(page.number)} of ${String(total)}`;
  if (page.status === 'failed') {
    return `${head}: could not be scanned, ${page.error ?? 'unknown error'}. ${page.url}`;
  }
  if (page.status === 'blocked') {
    return `${head}: blocked, ${page.error ?? 'unknown reason'}. ${page.url}`;
  }
  if (page.status === 'gated') {
    return `${head}: behind a gate, ${page.error ?? 'unknown reason'}. ${page.url}`;
  }
  const notScanned: Record<string, string> = {
    blocked: 'blocked',
    gated: 'behind a gate',
    failed: 'could not be scanned',
  };
  const failed = page.states
    .filter((s) => s.status !== 'scanned')
    .map(
      (s) =>
        `; ${stateLabel(s.state).toLowerCase()} ${notScanned[s.status] ?? s.status}, ${s.error ?? 'unknown error'}`,
    )
    .join('');
  const covered = page.states
    .filter((s) => s.covered)
    .map(
      (s) =>
        `; ${stateLabel(s.state).toLowerCase()} covered: ${s.covered ? coveredText(s.covered) : ''}`,
    )
    .join('');
  return `${head}: scanned, ${plural(page.failures, 'issue')}, ${String(page.needsReview)} needing review${failed}${covered}. ${page.url}`;
}

/** Reads a results.json file to compare; a bad file is a usage error. */
export async function readResults(path: string): Promise<ComparableResults> {
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch {
    throw new UsageError(`Could not read the results file: ${path}`);
  }
  try {
    return asComparableResults(JSON.parse(text) as unknown, path);
  } catch (err) {
    throw new UsageError(
      err instanceof SyntaxError
        ? `${path} is not valid JSON.`
        : err instanceof Error
          ? err.message
          : String(err),
    );
  }
}

/** The comparison with a baseline, as plain lines for the terminal. */
export function comparisonLines(c: Comparison): string[] {
  const lines = comparisonFacts(c).map(([label, text]) => `${label}: ${text}`);
  if (c.fixed.length > 0) {
    lines.push('Fixed:');
    for (const f of c.fixed) lines.push(`- ${fixedText(f)}`);
  }
  return lines;
}

export function summaryLines(results: ScanResults, outDir: string, files: string[]): string[] {
  const s = results.summary;
  const lines = [
    'Scan complete.',
    `Pages scanned: ${String(s.pagesScanned)} of ${String(s.pagesRequested)}`,
    `Failures: ${plural(s.failures.total, 'issue')} on ${plural(s.failures.elements, 'element')}`,
    `Critical: ${String(s.failures.critical)}, serious: ${String(s.failures.serious)}, moderate: ${String(s.failures.moderate)}, minor: ${String(s.failures.minor)}`,
    `Needing review: ${plural(s.needsReview.total, 'issue')} on ${plural(s.needsReview.elements, 'element')}`,
    `Success criteria not tested by automation: ${String(s.criteria['not-tested'] + s.criteria['satisfied-by-errata'])} of ${String(results.criteria.length)}`,
  ];
  if (results.settings.bestPractices) {
    lines.push(`Best practices: ${plural(s.bestPractices.total, 'issue')}`);
  }
  if (s.pagesBlocked > 0) {
    lines.push(`Pages blocked by the site: ${String(s.pagesBlocked)}. ${BLOCKED_ADVICE}`);
  }
  if (s.pagesGated > 0) {
    lines.push(`Pages behind a gate: ${String(s.pagesGated)}. ${GATED_ADVICE}`);
  }
  if (s.pagesCovered > 0) {
    lines.push(`Pages covered by a pop-up: ${String(s.pagesCovered)}. ${COVERED_ADVICE}`);
  }
  if (results.comparison) {
    lines.push('Compared with the baseline scan:');
    lines.push(...comparisonLines(results.comparison));
  }
  lines.push(`Output folder: ${shown(outDir)}`);
  const report =
    files.find((f) => f.endsWith(REPORT_FILES.html)) ??
    files.find((f) => f.endsWith(REPORT_FILES.md));
  if (report) lines.push(`Report: ${shown(report)}`);
  const manual = files.find((f) => f.endsWith(join('manual', 'README.md')));
  if (manual) lines.push(`Manual audit guidelines: ${shown(manual)}`);
  lines.push(
    'This is an automated scan, not an audit: it does not show conformance with WCAG or any law.',
  );
  return lines;
}

async function runScan(cmd: ScanCommand, io: Io): Promise<number> {
  // Check the URLs and the robots.txt choice before creating any folder.
  const urls = validateUrls(cmd.urls);
  const baseline = cmd.baseline === undefined ? undefined : await readResults(cmd.baseline);
  checkBrowserOptions({
    ...(cmd.locale === undefined ? {} : { locale: cmd.locale }),
    ...(cmd.timezone === undefined ? {} : { timezone: cmd.timezone }),
    ...(cmd.browserChannel === undefined ? {} : { browserChannel: cmd.browserChannel }),
    browserPlugins: cmd.browserPlugins,
    ...(cmd.engines ? { engines: cmd.engines } : {}),
  });
  const confirmations: Confirmation[] = [
    IGNORE_ROBOTS_CONFIRMATION(cmd.ignoreRobots),
    [
      cmd.stealth || cmd.browserPlugins.length > 0,
      '--stealth and --browser-plugin need confirmation. Add --yes to confirm that you own the site or are allowed to test it.',
      STEALTH_QUESTION,
    ],
    [
      cmd.consent === 'accept',
      '--consent accept needs confirmation. Add --yes to confirm that the scanner may accept cookies on your behalf.',
      ACCEPT_QUESTION,
    ],
  ];
  if (!(await confirmAll(confirmations, cmd.yes, io))) {
    io.stderr('Scan cancelled.');
    return EXIT_CODES.usage;
  }
  const progress = cmd.json ? io.stderr : io.stdout;
  const now = io.now?.() ?? new Date();
  const outDir =
    cmd.out !== undefined
      ? await useOutputDir(cmd.out)
      : await createOutputDir(cmd.outBase ?? DEFAULT_OUTPUT_BASE, urls[0] ?? '', now);
  const log = join(outDir, 'scan.log');
  const logLine = (line: string): Promise<void> =>
    appendFile(log, `${new Date().toISOString()} ${line}\n`, 'utf8');
  let logging = logLine(`Acessivo Scanner ${version}, axe-core ${axeVersion()}`);
  for (const url of urls) logging = logging.then(() => logLine(`Start page: ${url}`));

  const crawling = (cmd.depth ?? DEFAULTS.depth) > 0;
  if (!cmd.quiet) {
    if (crawling) {
      progress(`Finding pages from ${plural(urls.length, 'start page')}.`);
    }
    progress(`Output folder: ${shown(outDir)}`);
  }

  const options: ScanOptions = {
    urls,
    outDir,
    ...(cmd.profiles ? { profiles: cmd.profiles } : {}),
    ...(cmd.wcagVersion ? { wcagVersion: cmd.wcagVersion } : {}),
    ...(cmd.level ? { level: cmd.level } : {}),
    bestPractices: cmd.bestPractices,
    screenshots: cmd.screenshots,
    include: cmd.include,
    exclude: cmd.exclude,
    sitemaps: cmd.sitemaps,
    respectRobots: !cmd.ignoreRobots,
    allowManyPages: cmd.allowManyPages,
    log: (line) => {
      logging = logging.then(() => logLine(line));
    },
    onDiscovery: (fetched, found) => {
      if (!cmd.quiet && fetched % 10 === 0) {
        progress(`Finding pages: ${plural(fetched, 'page')} read, ${String(found)} found.`);
      }
    },
    onSample: (pages, discovery) => {
      if (!cmd.quiet) {
        if (discovery.mode === 'crawl') {
          progress(
            `Found ${plural(discovery.pagesFound, 'page')}; the sample has ${String(pages.length)}.`,
          );
        }
        progress(
          `Scanning ${plural(pages.length, 'page')} against ${selectionText(profileSelection(cmd))}, in ${statesText(statesToScan(cmd.states ?? DEFAULT_STATES))}.`,
        );
      }
      logging = logging.then(async () => {
        await logLine(`Sample seed: ${String(discovery.seed)}`);
        for (const [i, p] of pages.entries()) {
          await logLine(`Sample page ${String(i + 1)}: ${p.url} (${p.reasons.join('; ')})`);
        }
      });
    },
    onPage: (page, total) => {
      const line = pageLine(page, total);
      if (!cmd.quiet) progress(line);
      logging = logging.then(() => logLine(line));
    },
  };
  if (cmd.concurrency !== undefined) options.concurrency = cmd.concurrency;
  if (cmd.delayMs !== undefined) options.delayMs = cmd.delayMs;
  if (cmd.timeoutMs !== undefined) options.timeoutMs = cmd.timeoutMs;
  if (cmd.waitMs !== undefined) options.waitAfterLoadMs = cmd.waitMs;
  if (cmd.viewport !== undefined) options.viewport = cmd.viewport;
  if (cmd.states !== undefined) options.states = cmd.states;
  if (cmd.userAgent !== undefined) options.userAgent = cmd.userAgent;
  if (cmd.locale !== undefined) options.locale = cmd.locale;
  if (cmd.timezone !== undefined) options.timezone = cmd.timezone;
  if (cmd.browserChannel !== undefined) options.browserChannel = cmd.browserChannel;
  options.headed = cmd.headed;
  if (cmd.engines) options.engines = cmd.engines;
  if (cmd.stealth) options.stealth = true;
  if (cmd.browserPlugins.length > 0) options.browserPlugins = cmd.browserPlugins;
  options.scroll = cmd.scroll;
  options.consent = cmd.consent;
  options.dismiss = cmd.dismiss;
  if (cmd.consentSelector !== undefined) options.consentSelector = cmd.consentSelector;
  if (cmd.depth !== undefined) options.depth = cmd.depth;
  if (cmd.maxPages !== undefined) options.maxPages = cmd.maxPages;
  if (cmd.seed !== undefined) options.seed = cmd.seed;
  if (baseline) options.baseline = baseline;

  let results: ScanResults;
  try {
    results = await scan(options);
  } finally {
    await logging;
  }
  const files = await writeReports(results, outDir, cmd.formats);
  if (cmd.manual) files.push(...(await writeManual(results, outDir)));
  const code = exitCodeFor(results, cmd.failOn);
  if (results.summary.pagesBlocked > 0) {
    await logLine(
      `Pages blocked by the site: ${String(results.summary.pagesBlocked)}. ${BLOCKED_ADVICE}`,
    );
  }
  if (results.summary.pagesGated > 0) {
    await logLine(`Pages behind a gate: ${String(results.summary.pagesGated)}. ${GATED_ADVICE}`);
  }
  await logLine(`Finished. Exit code ${String(code)}.`);

  if (cmd.json) {
    io.stdout(
      JSON.stringify(
        {
          outDir,
          files,
          exitCode: code,
          summary: results.summary,
          ...(results.comparison
            ? {
                comparison: {
                  pages: results.comparison.pages,
                  counts: results.comparison.counts,
                  notes: results.comparison.notes,
                },
              }
            : {}),
        },
        null,
        2,
      ),
    );
  } else {
    for (const line of summaryLines(results, outDir, files)) io.stdout(line);
    if (code === EXIT_CODES.scanError) {
      io.stderr('Error: no page could be scanned. See scan.log in the output folder.');
    } else if (code === EXIT_CODES.failures && cmd.failOn) {
      io.stdout(
        results.comparison
          ? `Result: new failures at or above the "${cmd.failOn}" impact were found.`
          : `Result: failures at or above the "${cmd.failOn}" impact were found.`,
      );
    }
  }
  return code;
}

async function runCompare(cmd: CompareCommand, io: Io): Promise<number> {
  const before = await readResults(cmd.baseline);
  const after = await readResults(cmd.current);
  const comparison = compare(before, after);
  const byId = new Map(comparison.issues.map((i) => [i.id, i]));
  const issues = after.issues.map((issue) => {
    const b = byId.get(issue.id);
    return b ? { ...issue, baseline: { status: b.status, newElements: b.newElements } } : issue;
  });
  const code =
    cmd.failOn && hasFailingIssue(issues, cmd.failOn) ? EXIT_CODES.failures : EXIT_CODES.ok;
  if (cmd.json) {
    io.stdout(JSON.stringify({ exitCode: code, ...comparison }, null, 2));
    return code;
  }
  io.stdout(`Comparing ${cmd.baseline} (before) with ${cmd.current} (after).`);
  for (const line of comparisonLines(comparison)) io.stdout(line);
  const fresh = issues.filter((i) => i.baseline?.status === 'new' && !i.bestPractice);
  if (fresh.length > 0) {
    io.stdout('New:');
    for (const i of fresh) {
      io.stdout(
        `- Issue ${String(i.id)}: ${i.outcome === 'fail' ? 'Fail' : 'Needs review'}: ${i.help} (${i.engine} ${i.ruleId}), ${plural(i.nodes.length, 'element')} on ${i.pages ? `${String(i.pages.length)} pages` : i.pageUrl}`,
      );
    }
  }
  if (code === EXIT_CODES.failures && cmd.failOn) {
    io.stdout(`Result: new failures at or above the "${cmd.failOn}" impact were found.`);
  }
  return code;
}

/** The formats asked for, checked against those of the kind of file, in their order. */
function reportFormats<F extends string>(
  asked: string[] | undefined,
  known: readonly F[],
  kind: string,
): F[] {
  if (asked === undefined) return known.filter((f) => f !== 'json');
  const unknown = asked.filter((f) => !(known as readonly string[]).includes(f));
  if (unknown.length > 0) {
    throw new UsageError(
      `--formats for ${kind} takes a comma separated list of ${known.join(', ')}; unknown: ${unknown.join(', ')}.`,
    );
  }
  return known.filter((f) => asked.includes(f));
}

/** Whether a file or folder exists. */
async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/** The report command: reports from a results.json, or an audit report from an audit.json. */
async function runReport(cmd: ReportCommand, io: Io): Promise<number> {
  let text: string;
  try {
    text = await readFile(cmd.file, 'utf8');
  } catch {
    throw new UsageError(`Could not read the file: ${cmd.file}`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text) as unknown;
  } catch {
    throw new UsageError(`${cmd.file} is not valid JSON.`);
  }
  const from = dirname(resolve(cmd.file));
  const outDir = resolve(cmd.out ?? from);
  const isAudit =
    typeof value === 'object' && value !== null && 'findings' in value && 'details' in value;

  let files: string[];
  let audit: AuditFile | undefined;
  if (isAudit) {
    try {
      audit = checkAudit(value);
    } catch (err) {
      throw new UsageError(err instanceof Error ? err.message : String(err));
    }
    const formats = reportFormats<AuditReportFormat>(
      cmd.formats,
      AUDIT_REPORT_FORMATS,
      'an audit.json',
    );
    files = await writeAuditReports(audit, outDir, formats, {
      generator: `Acessivo Scanner ${version}`,
    });
  } else {
    let results: ScanResults;
    try {
      results = asComparableResults(value, cmd.file) as ScanResults;
    } catch (err) {
      throw new UsageError(err instanceof Error ? err.message : String(err));
    }
    if (!results.schemaVersion.startsWith('1.') || !Array.isArray(results.standards)) {
      throw new UsageError(
        `${cmd.file} is not in version ${RESULTS_SCHEMA_VERSION} of the results schema, so its reports cannot be written again.`,
      );
    }
    const formats = reportFormats<ReportFormat>(cmd.formats, REPORT_FORMATS, 'a results.json');
    await mkdir(outDir, { recursive: true });
    files = await writeReports(results, outDir, formats);
    if (cmd.manual) files.push(...(await writeManual(results, outDir)));
  }
  const evidence = join(from, 'evidence');
  const copied = outDir !== from && (await exists(evidence));
  if (copied) await cp(evidence, join(outDir, 'evidence'), { recursive: true });

  const view = audit ? auditView(audit) : undefined;
  if (cmd.json) {
    io.stdout(
      JSON.stringify(
        {
          kind: audit ? 'audit' : 'results',
          outDir,
          files,
          evidenceCopied: copied,
          ...(view ? { draft: hasGaps(view.gaps), gaps: view.gaps } : {}),
        },
        null,
        2,
      ),
    );
    return EXIT_CODES.ok;
  }
  io.stdout(`Read: ${cmd.file} (${audit ? 'an audit' : 'scan results'})`);
  for (const f of files) io.stdout(`Written: ${shown(f)}`);
  if (copied) io.stdout(`Evidence copied to: ${shown(join(outDir, 'evidence'))}`);
  if (view && hasGaps(view.gaps)) {
    const g = view.gaps;
    io.stdout(
      `Draft: the audit has gaps, so the report is marked as a draft. Criteria not tested: ${String(g.notTested)}. Automated results not reviewed: ${String(g.unreviewed)}. Requirements outside WCAG not tested: ${String(g.requirementsNotTested)}. Outcome recorded: ${g.outcomeMissing ? 'no' : 'yes'}.${g.toRetest > 0 ? ` Findings not retested: ${String(g.toRetest)}.` : ''}`,
    );
  }
  return EXIT_CODES.ok;
}

/** "WCAG 2.2 level AA, with UK Public Sector Bodies Accessibility Regulations 2018". */
function selectionText(s: ProfileSelection): string {
  const wcag = `WCAG ${s.wcagVersion} level ${s.level}`;
  return s.standards.length === 0
    ? wcag
    : `${wcag}, with ${s.standards.map((st) => st.shortName).join(', ')}`;
}

/** The profiles and standards commands: plain label: value records, or JSON. */
function runList(cmd: ListCommand, io: Io): number {
  if (cmd.command === 'profiles') {
    const data = profilesData();
    if (cmd.json) {
      io.stdout(JSON.stringify(data.profiles, null, 2));
      return EXIT_CODES.ok;
    }
    io.stdout(
      `Profiles: ${String(data.profiles.length)}. Choose with --profile; combine with commas.`,
    );
    for (const p of data.profiles) {
      io.stdout('');
      io.stdout(`Profile: ${p.id}`);
      io.stdout(`Name: ${p.name}`);
      io.stdout(`Scans at: WCAG ${p.wcag.version} level ${p.wcag.level}`);
      io.stdout(`Standards and laws: ${p.standards.join(', ') || 'none, WCAG only'}`);
      io.stdout(`Description: ${p.description}`);
    }
    return EXIT_CODES.ok;
  }
  const data = standardsData();
  if (cmd.json) {
    io.stdout(JSON.stringify(data.standards, null, 2));
    return EXIT_CODES.ok;
  }
  io.stdout(`Standards and laws: ${String(data.standards.length)}. Not legal advice.`);
  for (const s of data.standards) {
    io.stdout('');
    io.stdout(`Standard: ${s.id}`);
    io.stdout(`Name: ${s.name}`);
    io.stdout(`Kind: ${s.kind}, ${s.jurisdiction}`);
    io.stdout(`WCAG: ${s.wcag.version} level ${s.wcag.level} (${ROLE_LABELS[s.wcag.role]})`);
    io.stdout(`Requirements outside WCAG: ${String(s.requirements.length)}`);
    io.stdout(`Last reviewed: ${s.lastReviewed} (${s.status})`);
    for (const src of s.sources) io.stdout(`Source: ${src.title}: ${src.url}`);
  }
  return EXIT_CODES.ok;
}

/** The pages command: the pages a scan would choose, without scanning them. */
async function runPages(cmd: PagesCommand, io: Io): Promise<number> {
  const urls = validateUrls(cmd.urls);
  checkBrowserOptions({
    ...(cmd.locale === undefined ? {} : { locale: cmd.locale }),
    ...(cmd.browserChannel === undefined ? {} : { browserChannel: cmd.browserChannel }),
  });
  if (!(await confirmAll([IGNORE_ROBOTS_CONFIRMATION(cmd.ignoreRobots)], cmd.yes, io))) {
    io.stderr('Cancelled.');
    return EXIT_CODES.usage;
  }
  // Standard output holds only the list, so progress goes to standard error.
  const progress = io.stderr;
  const crawling = (cmd.depth ?? DEFAULTS.depth) > 0;
  if (crawling) progress(`Finding pages from ${plural(urls.length, 'start page')}.`);
  const options: DiscoverPagesOptions = {
    urls,
    include: cmd.include,
    exclude: cmd.exclude,
    sitemaps: cmd.sitemaps,
    respectRobots: !cmd.ignoreRobots,
    allowManyPages: cmd.allowManyPages,
    onDiscovery: (fetched, found) => {
      if (fetched % 10 === 0) {
        progress(`Finding pages: ${plural(fetched, 'page')} read, ${String(found)} found.`);
      }
    },
  };
  if (cmd.depth !== undefined) options.depth = cmd.depth;
  if (cmd.maxPages !== undefined) options.maxPages = cmd.maxPages;
  if (cmd.seed !== undefined) options.seed = cmd.seed;
  if (cmd.userAgent !== undefined) options.userAgent = cmd.userAgent;
  if (cmd.locale !== undefined) options.locale = cmd.locale;
  if (cmd.timeoutMs !== undefined) options.timeoutMs = cmd.timeoutMs;
  if (cmd.concurrency !== undefined) options.concurrency = cmd.concurrency;
  if (cmd.delayMs !== undefined) options.delayMs = cmd.delayMs;
  if (cmd.browserChannel !== undefined) options.browserChannel = cmd.browserChannel;

  const found = await discoverPages(options);
  for (const u of found.unreachable) progress(`Could not be read: ${u.url} (${u.reason}).`);
  // Start pages that could not be read are listed, as a scan would try
  // them; but a list of nothing else is not a list of pages found.
  const unreadable = new Set(found.unreachable.map((u) => u.url));
  if (found.pages.every((p) => unreadable.has(p.url))) {
    throw new ScanError('No page could be found: no start page could be read.');
  }
  const text = cmd.json ? pagesJson(found) : pagesText(found);
  if (cmd.out === undefined) io.stdout(text.trimEnd());
  else {
    try {
      await writeFile(cmd.out, text, 'utf8');
    } catch (err) {
      throw new UsageError(
        `Could not write ${cmd.out}: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }
  progress(pagesSummary(found));
  if (cmd.out !== undefined) progress(`Written: ${shown(resolve(cmd.out))}`);
  return EXIT_CODES.ok;
}

/** Runs the command line tool and returns the exit code. */
export async function run(argv: string[], io: Io): Promise<number> {
  try {
    const cmd = await parseCommand(argv);
    switch (cmd.command) {
      case 'help':
        io.stdout(helpFor(cmd.topic).trimEnd());
        return EXIT_CODES.ok;
      case 'version': {
        const versions = {
          '@acessivo/scanner': version,
          'axe-core': axeVersion(),
          playwright: playwrightVersion(),
        };
        if (cmd.json) io.stdout(JSON.stringify(versions, null, 2));
        else for (const [name, v] of Object.entries(versions)) io.stdout(`${name}: ${v}`);
        return EXIT_CODES.ok;
      }
      case 'scan':
        return await runScan(cmd, io);
      case 'compare':
        return await runCompare(cmd, io);
      case 'report':
        return await runReport(cmd, io);
      case 'pages':
        return await runPages(cmd, io);
      case 'profiles':
      case 'standards':
        return runList(cmd, io);
    }
  } catch (err) {
    if (err instanceof UsageError) {
      io.stderr(`Error: ${err.message}`);
      return EXIT_CODES.usage;
    }
    if (err instanceof ScanError) {
      io.stderr(`Error: ${err.message}`);
      return EXIT_CODES.scanError;
    }
    io.stderr(`Error: ${err instanceof Error ? err.message : String(err)}`);
    return EXIT_CODES.scanError;
  }
}
