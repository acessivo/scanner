import { DEFAULT_OUTPUT_BASE } from '../output.js';
import { DEFAULTS, PAGE_CAP } from '../scan.js';

export const MAIN_HELP = `Acessivo Scanner: scan websites for accessibility issues and write audit reports.

Usage: acessivo-scanner <command> [options]

Commands:
  scan <url...>   Scan pages and write reports to a new folder.
  pages <url...>  List the pages a scan would choose, and why, without
                  scanning them.
  report <file>   Write reports again from a results.json, or the manual
                  audit report from an audit.json.
  compare <before> <after>
                  Compare two results.json files: new, existing and
                  fixed issues.
  profiles        List the profiles: named selections of a WCAG version
                  and level and the standards and laws to report on.
  standards       List the standards and laws, with their sources and
                  last reviewed dates.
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

Finds pages by following links from the start URLs and reading the
sitemap, chooses a sample following W3C WCAG-EM (home page, common pages,
one page per template, navigation and footer links, then random pages),
scans it in headless Chromium with axe-core, on desktop and as a mobile
phone by default, walks each page with the Tab key, checks reflow, zoom,
text spacing, orientation, motion, titles, language and consistency across
pages, and writes reports, manual audit guidelines, screenshots and a
log to a new folder.

What to scan:
  --urls-file <path>      Also scan the URLs in this file, one per line.
                          Blank lines and lines starting with # are skipped.
                          With no URL on the command line, the file is
                          scanned as a list, without following links.
  --depth <n>             Links to follow from the start pages; 0 scans only
                          the URLs given. Default: ${String(DEFAULTS.depth)}.
  --max-pages <n>         Most pages to scan, start pages included (they are
                          always scanned). Default: ${String(DEFAULTS.maxPages)}.
  --allow-many-pages      Allow --max-pages above ${String(PAGE_CAP)}.
  --include <pattern>     Scan only matching URLs. * matches anything.
                          /blog/* matches paths on the start sites; a full
                          URL pattern such as https://docs.example.com/*
                          can name another site. Repeat for more patterns.
  --exclude <pattern>     Never scan matching URLs. Repeat for more.
  --sitemap <url>         Also read this sitemap. Repeat for more. By default
                          the sitemaps in robots.txt, or /sitemap.xml.
  --ignore-robots         Do not follow robots.txt. Only for sites you own or
                          may test: asks for confirmation.
  --yes, -y               Confirm --ignore-robots or --consent accept without
                          asking.
  --seed <n>              Repeat the random part of an earlier sample: the
                          seed is in the report and scan.log. Run
                          acessivo-scanner pages to see the sample first.
  --profile <list>        Comma separated profiles: the standards and laws
                          to report on, such as uk-public-sector or eu-eaa.
                          The scan runs once at the highest WCAG version
                          and level they need. List them with
                          acessivo-scanner profiles. Default: wcag22-aa.
  --wcag <version>        WCAG version: 2.0, 2.1 or 2.2. Default: 2.2. With
                          --profile, a profile may raise it.
  --level <level>         WCAG level: A, AA or AAA. Default: AA. With
                          --profile, a profile may raise it.
  --best-practices        Also run best-practice rules, reported apart
                          from WCAG results. Default: off.

Output:
  --out <folder>          Write to this folder; it must be new or empty.
  --out-base <folder>     Create a new folder named after the host and time
                          in this folder. Default: ${DEFAULT_OUTPUT_BASE}
  --formats <list>        Comma separated: html, md, json, csv, sarif.
                          Default: all.
  --no-screenshots        Do not take page or element screenshots.
  --no-manual             Do not write the manual audit guidelines (the
                          manual folder).
  --json                  Print a summary as JSON on standard output, and
                          progress on standard error.
  --quiet                 Print only errors and the summary.

Browser and politeness:
  --concurrency <n>       Pages scanned at the same time. Default: 2.
  --delay <seconds>       Minimum time between two page loads. Default: 1.
  --timeout <seconds>     Time limit to load a page. Default: 30.
  --wait <seconds>        Time to wait after a page loads. Default: 0.5.
  --states <list>         Extra states to scan each page in, besides desktop,
                          comma separated: mobile (an Android phone), dark
                          (dark colour scheme), reduced-motion,
                          forced-colors; or all, or none for desktop only.
                          Default: mobile.
  --viewport <WxH>        Desktop viewport in CSS pixels, also used by the
                          dark, reduced-motion and forced-colors states.
                          Default: 1366x768.
  --user-agent <text>     Replace the user agent in every state. By default
                          the scanner adds AcessivoScanner and its version
                          to Chromium's, or to the phone's when mobile.
  --locale <tag>          Language for the browser's languages,
                          Accept-Language and formatting, as a BCP 47 tag
                          such as pt-PT. Default: en-GB.
  --timezone <zone>       IANA time zone such as Europe/Lisbon.
                          Default: this computer's.
  --browser-channel <name>
                          chromium (the build Playwright installs), or an
                          installed chrome or msedge. Default: chromium.
  --headed                Show the browser window instead of running
                          headless, for sites that treat headless browsers
                          differently. Needs a display (xvfb-run on servers).
  --engines <list>        Rule engines, comma separated: axe (axe-core,
                          always on) and ibm (IBM Equal Access). Default: axe.
                          Elements both report for a criterion are merged.
  --stealth               Remove the remaining signs of automation, through
                          the optional playwright-extra and
                          puppeteer-extra-plugin-stealth packages. Only for
                          sites you own or may test whose bot protection
                          blocks the scanner. Asks for confirmation. Keeps
                          the AcessivoScanner user agent and robots.txt.
  --browser-plugin <name> Load a playwright-extra plugin by package name
                          (repeatable). Asks for confirmation. Plugins that
                          solve CAPTCHAs are refused.
  --no-scroll             Do not scroll through pages to load lazy content.

Cookie banners and pop-ups:
  --consent <mode>        What to do with cookie banners, after auditing the
                          banner once per state: reject (answer as a visitor
                          who declines), accept (asks for confirmation),
                          hide (remove without answering) or leave (audit
                          every page with it showing). Default: reject.
  --consent-selector <css>
                          The banner control to activate, for banners the
                          scanner does not recognise.
  --dismiss <css>         Close control of another pop-up (newsletter,
                          survey) to close after auditing it. Repeat for more.

Results:
  --fail-on <impact>      Exit with code 1 when a WCAG failure has this impact
                          or worse: critical, serious, moderate or minor.
                          With --baseline, only failures with new elements,
                          or on pages the baseline did not scan, count.
  --baseline <file>       Compare with an earlier results.json of the same
                          site: each issue is marked new or found before,
                          and the reports list the fixed ones. Only pages
                          both scans covered are compared.

Exit codes:
  0  The scan completed, with no failure at or above --fail-on.
  1  The scan completed, with failures at or above --fail-on.
  2  Invalid command or options.
  3  The scan could not complete, for example no page could be loaded.

Links that look like actions (log out, delete, unsubscribe) and files
(PDF, images) are never loaded as pages. Forms are never submitted, and
no control is activated apart from the cookie banner choice and the
--dismiss close controls.
Pages that answer 403 or 429, or that show a bot challenge, are marked
blocked and not audited; challenges are never solved. Pages behind an age
gate, a paywall or a sign-in wall are marked behind a gate and not
audited; gates are never answered. Pages that a pop-up covers are audited
and marked covered by a pop-up.

Examples:
  acessivo-scanner scan https://example.com/ --fail-on serious
  acessivo-scanner scan https://example.com/ --max-pages 50 --exclude '/shop/*'
  acessivo-scanner scan https://example.com/a https://example.com/b --depth 0
  acessivo-scanner scan https://example.com/ --states mobile,dark,forced-colors
  acessivo-scanner scan https://example.gov.uk/ --profile uk-public-sector
`;

export const PAGES_HELP = `Usage: acessivo-scanner pages <url...> [options]

Finds pages and chooses the sample exactly as scan does, then lists them
with the reasons each was chosen, without scanning them. With the same
options and seed, scan scans these pages in this order. No output folder
is written and no check is run.

The list goes to standard output as a URL file: a header of comment lines
with the start pages, the options, the seed, and the pages found and
fetched; then each URL on its own line after comment lines with its
reasons; then the pages left out and why, as comments. Edit it, then scan
exactly those pages with:

  acessivo-scanner scan --urls-file pages.txt

Progress and the closing summary go to standard error, so standard output
holds only the list.

Options:
  --urls-file <path>      Also start from the URLs in this file, one per
                          line. With no URL on the command line, the file is
                          a list, and no links are followed.
  --depth <n>             Links to follow from the start pages; 0 lists only
                          the URLs given. Default: ${String(DEFAULTS.depth)}.
  --max-pages <n>         Most pages to list, start pages included (they are
                          always listed). Default: ${String(DEFAULTS.maxPages)}.
  --allow-many-pages      Allow --max-pages above ${String(PAGE_CAP)}.
  --include <pattern>     Only matching URLs, as for scan. Repeat for more.
  --exclude <pattern>     Never matching URLs, as for scan. Repeat for more.
  --sitemap <url>         Also read this sitemap. Repeat for more.
  --ignore-robots         Do not follow robots.txt. Only for sites you own or
                          may test: asks for confirmation.
  --yes, -y               Confirm --ignore-robots without asking.
  --seed <n>              The seed of the random part of the sample. By
                          default a random one, shown in the header.
  --user-agent <text>     Replace the user agent. Without it, the browser
                          is started to read its own, as in a scan.
  --locale <tag>          Accept-Language and the browser's language, as a
                          BCP 47 tag. Default: en-GB.
  --timeout <seconds>     Time limit to load a page. Default: 30.
  --concurrency <n>       Pages read at the same time. Default: 2.
  --delay <seconds>       Minimum time between two requests. Default: 1.
  --browser-channel <name>
                          chromium, chrome or msedge, for pages whose links
                          are added by scripts. Default: chromium.
  --out <file>            Write the list to this file instead of standard
                          output. A file with that name is replaced.
  --json                  Write the pages, their reasons and the discovery
                          object of results.json (templates, pages left out
                          and why) as JSON instead.

Exit codes:
  0  At least one page is listed.
  2  Invalid command or options.
  3  No page could be found, for example the start page could not be read
     or robots.txt disallows every page.

Examples:
  acessivo-scanner pages https://example.com/ --max-pages 50 --out pages.txt
  acessivo-scanner scan --urls-file pages.txt
  acessivo-scanner pages https://example.com/ --seed 42 --json
`;

export const COMPARE_HELP = `Usage: acessivo-scanner compare <before> <after> [options]

Compares two results.json files of the same site, the earlier one first,
and prints the new, existing and fixed issues. Elements are matched by
rule, outcome, criteria, selector and page address, and only on pages both
scans covered: an issue on a page only one scan reached is neither new nor
fixed. Elements grouped as site-wide in one scan still match the same
elements on each page in the other.

Options:
  --fail-on <impact>      Exit with code 1 when a WCAG failure with new
                          elements, or on a page the earlier scan did not
                          cover, has this impact or worse: critical,
                          serious, moderate or minor.
  --json                  Print the comparison as JSON.

Exit codes:
  0  Compared, with no new failure at or above --fail-on.
  1  Compared, with new failures at or above --fail-on.
  2  Invalid command, options or files.

Example:
  acessivo-scanner compare old/results.json new/results.json --fail-on serious
`;

export const REPORT_HELP = `Usage: acessivo-scanner report <file> [options]

Writes reports from a saved file, into the file's own folder unless --out
is given:

- From a results.json of a scan: the scan reports and the manual audit
  guidelines, written again, for example in another format.
- From an audit.json of a manual audit, such as one exported by the
  Acessivo Audit browser extension (unzip the export first): the manual
  audit report, report.html, report.md and findings.csv. Screenshots are
  read from the evidence folder next to audit.json. An audit with gaps
  (criteria not tested, automated results not reviewed, no outcome) gets
  a report marked as a draft.

The kind of file is told from its contents.

Options:
  --out <dir>             Folder to write to; created if needed, and the
                          evidence folder is copied into it. Files there
                          with the same names are replaced.
  --formats <list>        Comma separated. For a results.json: html, md,
                          json, csv, sarif (default: all but json). For an
                          audit.json: html, md, csv, json (default: all
                          but json).
  --no-manual             For a results.json: leave out the manual audit
                          guidelines.
  --json                  Print what was written as JSON.

Exit codes:
  0  Written.
  2  Invalid command, options or file.

Examples:
  acessivo-scanner report accessibility-reports/example.com-20261228T101500Z/results.json --formats html
  acessivo-scanner report my-audit/audit.json --out my-audit-report
`;

export const PROFILES_HELP = `Usage: acessivo-scanner profiles [--json]

Lists the profiles for scan --profile: each one's WCAG version and level
and the standards and laws it reports on. Profiles can be combined with
commas, such as --profile uk-public-sector,eu-eaa.
`;

export const STANDARDS_HELP = `Usage: acessivo-scanner standards [--json]

Lists the standards and laws the profiles report on, with the WCAG version
and level each references, how it uses them, its sources and the date it
was last checked against them. Not legal advice.
`;

export function helpFor(topic?: string): string {
  if (topic === 'scan') return SCAN_HELP;
  if (topic === 'profiles') return PROFILES_HELP;
  if (topic === 'standards') return STANDARDS_HELP;
  if (topic === 'compare') return COMPARE_HELP;
  if (topic === 'report') return REPORT_HELP;
  if (topic === 'pages') return PAGES_HELP;
  return MAIN_HELP;
}
