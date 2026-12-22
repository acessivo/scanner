import { DEFAULT_OUTPUT_BASE } from '../output.js';

export const MAIN_HELP = `Acessivo Scanner: scan websites for accessibility issues and write audit reports.

Usage: acessivo-scanner <command> [options]

Commands:
  scan <url...>   Scan pages and write reports to a new folder.
  help [command]  Show help for a command.
  version         Show the versions of the tool, its rule engine and browser library.

Options for every command:
  --help, -h      Show help.
  --version, -v   Show versions.

Automated scans find only some accessibility issues. Reports never claim
conformance with WCAG or any standard or law, and are not legal advice.

Only scan sites you are allowed to test. See RESPONSIBLE_USE.md:
https://github.com/acessivo/scanner/blob/main/RESPONSIBLE_USE.md
`;

export const SCAN_HELP = `Usage: acessivo-scanner scan <url...> [options]

Scans each URL (no crawling) in headless Chromium with axe-core, and writes
reports, screenshots and a log to a new folder.

What to scan:
  --urls-file <path>      Also scan the URLs in this file, one per line.
                          Blank lines and lines starting with # are skipped.
  --wcag <version>        WCAG version: 2.0, 2.1 or 2.2. Default: 2.2.
  --level <level>         WCAG level: A, AA or AAA. Default: AA.
  --best-practices        Also run best-practice rules, reported apart
                          from WCAG results. Default: off.

Output:
  --out <folder>          Write to this folder; it must be new or empty.
  --out-base <folder>     Create a new folder named after the host and time
                          in this folder. Default: ${DEFAULT_OUTPUT_BASE}
  --formats <list>        Comma separated: html, md, json, csv. Default: all.
  --no-screenshots        Do not take page or element screenshots.
  --json                  Print a summary as JSON on standard output, and
                          progress on standard error.
  --quiet                 Print only errors and the summary.

Browser and politeness:
  --concurrency <n>       Pages scanned at the same time. Default: 2.
  --delay <seconds>       Minimum time between two page loads. Default: 1.
  --timeout <seconds>     Time limit to load a page. Default: 30.
  --wait <seconds>        Time to wait after a page loads. Default: 0.5.
  --viewport <WxH>        Viewport in CSS pixels. Default: 1280x800.
  --user-agent <text>     Replace the user agent. By default the scanner adds
                          AcessivoScanner and its version to Chromium's.

Results:
  --fail-on <impact>      Exit with code 1 when a WCAG failure has this impact
                          or worse: critical, serious, moderate or minor.

Exit codes:
  0  The scan completed, with no failure at or above --fail-on.
  1  The scan completed, with failures at or above --fail-on.
  2  Invalid command or options.
  3  The scan could not complete, for example no page could be loaded.

Example:
  acessivo-scanner scan https://example.com/ https://example.com/contact --fail-on serious
`;

export function helpFor(topic?: string): string {
  return topic === 'scan' ? SCAN_HELP : MAIN_HELP;
}
