# Acessivo Scanner

A command line tool and Node.js library that scans websites for accessibility issues against WCAG 2.2, 2.1 and 2.0, and maps the results to EN 301 549, the European Accessibility Act, the Web Accessibility Directive, the UK Public Sector Bodies Accessibility Regulations, the Equality Act 2010, Section 508 and the ADA. Each scan writes an automated audit report (HTML, Markdown, JSON, CSV and SARIF) and manual audit guidelines to a folder.

Status: version 1. It finds pages on a site, chooses a sample, scans it with axe-core and walks and resizes each page to check keyboard use, reflow, zoom, text spacing, orientation, motion, titles, language and consistency (see [the scanner's own checks](docs/checks.md)), reports on standards and laws through profiles (see [standards and laws](docs/standards.md)), and writes manual audit guidelines (see [manual audit guidelines](docs/manual.md)); see the [changelog](CHANGELOG.md). The results format (`results.json`, [its JSON Schema](schema/results.v1.json)) is stable in version 1: later 1.x releases only add to it.

## Quick start

You need Node.js 24 or later.

```sh
npx playwright install chromium
npx @acessivo/scanner scan https://example.com/
```

The first command downloads the Chromium build the scanner uses; you need it once. The scan follows links from the start page and reads the sitemap (respecting `robots.txt`), chooses up to 25 pages following [W3C WCAG-EM](https://www.w3.org/TR/WCAG-EM/) and says why each was chosen (see [how pages are found](docs/discovery.md)). Each page is scanned on desktop and as a mobile phone (see [states](docs/states.md)), in a browser set up like a visitor's (see [the browser](docs/browser.md)). It writes a new folder in `accessibility-reports/` with:

- `report.html`: the report, to read in a browser.
- `report.md`: the same report in Markdown, for issue trackers and pull requests.
- `results.json`: every result, following [the results JSON Schema](schema/results.v1.json).
- `issues.csv`: one row per issue and element, for spreadsheets.
- `results.sarif`: SARIF 2.1.0, for code scanning tools such as GitHub code scanning (see [SARIF output](docs/sarif.md)).
- `manual/`: manual audit guidelines: a checklist of every success criterion in scope (Markdown and CSV), one file per page listing what it contains to check by hand, the requirements outside WCAG of the chosen standards, a draft manual audit report and, for the public sector profiles, a draft accessibility statement (see [manual audit guidelines](docs/manual.md)). `--no-manual` leaves it out.
- `evidence/`: screenshots of each page and of each element with an issue.
- `scan.log`: what was read, skipped and why, and what happened to each page.

Useful options:

- `--profile uk-public-sector`: the standards and laws to report on, besides WCAG: `wcag22-aa` (default), `uk-public-sector`, `uk`, `eu-eaa`, `eu-public-sector`, `us-508`, `us-ada` or `all`, combined with commas. The report gets a "Standards and laws" section with the criteria each includes and its requirements outside WCAG (see [standards and laws](docs/standards.md); `acessivo-scanner profiles` and `acessivo-scanner standards` list them). Not legal advice.
- `--wcag 2.1 --level AA`: the WCAG version (2.0, 2.1 or 2.2, default 2.2) and level (A, AA or AAA, default AA).
- `--max-pages 50`: scan more pages (default 25).
- `--depth 0`: scan only the URLs given, without following links.
- `--include '/blog/*'` and `--exclude '/shop/*'`: keep the scan to, or away from, some addresses.
- `--urls-file pages.txt`: scan the URLs in a file, one per line, as a list.
- `acessivo-scanner pages https://example.com/ --out pages.txt`: list the pages a scan would choose, and why, without scanning them; edit the list and scan exactly those pages with `scan --urls-file pages.txt` (see [seeing the sample before a scan](docs/discovery.md#seeing-the-sample-before-a-scan)).
- `--states mobile,dark`: the states to scan each page in besides desktop: `mobile`, `dark`, `reduced-motion`, `forced-colors`, `all` or `none` (default `mobile`).
- `--consent reject`: what to do with cookie banners after auditing them: `reject` (default), `accept`, `hide` or `leave` (see [cookie banners](docs/consent.md)).
- `--locale pt-PT`: the language the browser asks for (default `en-GB`); `--timezone Europe/Lisbon` sets the time zone.
- `--engines axe,ibm`: also run the IBM Equal Access engine next to axe-core (off by default); elements both report are merged (see [rule engines](docs/engines.md)).
- `--stealth`: for a site you own or may test whose bot protection blocks the scanner; needs the optional `playwright-extra` and `puppeteer-extra-plugin-stealth` packages (see [the browser](docs/browser.md#optional-plugins)).
- `--fail-on serious`: exit with code 1 when a failure is serious or critical, to fail a build.
- `--baseline previous/results.json`: compare with an earlier scan of the same site; issues are marked new or found before, the fixed ones are listed, and `--fail-on` counts only new failures (see [site-wide issues and comparing scans](docs/compare.md)). `acessivo-scanner compare old/results.json new/results.json` compares two saved scans.
- `--json`: print a summary as JSON.

Run `npx @acessivo/scanner scan --help` for every option and the exit codes.

`acessivo-scanner report <results.json>` writes a scan's reports and manual guidelines again from its saved results, for example in other formats (`--formats`) or into another folder (`--out`).

## Use as a library

```js
import { createOutputDir, scan, writeReports } from '@acessivo/scanner';

const outDir = await createOutputDir('accessibility-reports', 'https://example.com/', new Date());
const results = await scan({ urls: ['https://example.com/'], outDir });
await writeReports(results, outDir);
```

`discoverPages(options)` returns the pages a scan with the same options would choose, with their reasons, without scanning them.

To use the WCAG data, the results model, the page inventory and the report writers in a browser, for example in a browser extension, import `@acessivo/scanner/core` and `@acessivo/scanner/page/inventory` instead: see [using the scanner in a browser](docs/core.md).

## Manual audits with the Acessivo Audit extension

[Acessivo Audit](https://github.com/acessivo/extension) is a browser extension for Chrome, Edge and Firefox, built on this package, for the manual part of an audit. It opens a scan's output folder and turns its results and manual audit guidelines into a guided audit, page by page and criterion by criterion, and runs the same checks in your own browser on pages a scan cannot reach, such as pages behind a sign-in. Its results use the same results model, mappings and report formats as the scanner.

The extension saves an audit as `audit.json`, in the audit file format the scanner owns ([its JSON Schema](schema/audit.v1.json)). `acessivo-scanner report audit.json` writes the manual audit report from it: `report.html`, `report.md` and `findings.csv`, with the auditor's results apart from the automated ones, the findings by criterion and by page, the auditor's outcome and, for a retest, what was fixed (see [audit files and reports](docs/audit.md)).

## What automated testing can and cannot find

Automated tools find only part of the accessibility issues on a page. A scan with this tool never shows that a site conforms to WCAG or complies with any standard or law: every report lists what automation found, what needs a person to review, and what automation did not test at all. Use the manual audit guidelines it writes to cover the rest. Nothing in the reports is legal advice.

## Responsible use

You can scan any site without an account or proof that you own it, so you are responsible for what you scan. Read [RESPONSIBLE_USE.md](RESPONSIBLE_USE.md) before scanning a site that is not yours.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## About

Acessivo Scanner is made by [Acessivo](https://acessivo.com), which also offers manual accessibility audits.

## License

[MIT](LICENSE), copyright 2026 Pedro Ferreira.
