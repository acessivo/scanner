import { appendFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';

import { axeVersion } from '../engines/axe.js';
import { ScanError, UsageError } from '../errors.js';
import { EXIT_CODES, exitCodeFor } from '../exit-codes.js';
import type { PageResult, ScanResults } from '../model/types.js';
import { createOutputDir, DEFAULT_OUTPUT_BASE, useOutputDir } from '../output.js';
import { REPORT_FILES, writeReports } from '../reports/index.js';
import { plural } from '../reports/text.js';
import { scan, validateUrls } from '../scan.js';
import type { ScanOptions } from '../scan.js';
import { version } from '../version.js';
import { parseCommand } from './args.js';
import type { ScanCommand } from './args.js';
import { helpFor } from './help.js';

export interface Io {
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** Current time, for the output folder name. */
  now?: () => Date;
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
  return `${head}: scanned, ${plural(page.failures, 'issue')}, ${String(page.needsReview)} needing review. ${page.url}`;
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
  lines.push(`Output folder: ${shown(outDir)}`);
  const report =
    files.find((f) => f.endsWith(REPORT_FILES.html)) ??
    files.find((f) => f.endsWith(REPORT_FILES.md));
  if (report) lines.push(`Report: ${shown(report)}`);
  lines.push(
    'This is an automated scan, not an audit: it does not show conformance with WCAG or any law.',
  );
  return lines;
}

async function runScan(cmd: ScanCommand, io: Io): Promise<number> {
  // Check the URLs before creating any folder.
  const urls = validateUrls(cmd.urls);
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
  for (const url of urls) logging = logging.then(() => logLine(`Requested: ${url}`));

  if (!cmd.quiet) {
    progress(
      `Scanning ${plural(urls.length, 'page')} against WCAG ${cmd.wcagVersion} level ${cmd.level}.`,
    );
    progress(`Output folder: ${shown(outDir)}`);
  }

  const options: ScanOptions = {
    urls,
    outDir,
    wcagVersion: cmd.wcagVersion,
    level: cmd.level,
    bestPractices: cmd.bestPractices,
    screenshots: cmd.screenshots,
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
  if (cmd.userAgent !== undefined) options.userAgent = cmd.userAgent;

  let results: ScanResults;
  try {
    results = await scan(options);
  } finally {
    await logging;
  }
  const files = await writeReports(results, outDir, cmd.formats);
  const code = exitCodeFor(results, cmd.failOn);
  await logLine(`Finished. Exit code ${String(code)}.`);

  if (cmd.json) {
    io.stdout(
      JSON.stringify(
        {
          outDir,
          files,
          exitCode: code,
          summary: results.summary,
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
      io.stdout(`Result: failures at or above the "${cmd.failOn}" impact were found.`);
    }
  }
  return code;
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
