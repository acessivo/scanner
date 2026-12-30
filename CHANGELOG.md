# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.2.0 - 2026-12-30

### Added

- `acessivo-scanner pages <url...>`: lists the pages a scan would choose, and why, without scanning them. It takes the discovery options of `scan` (`--max-pages` with the same default and cap, `--depth`, `--include`, `--exclude`, `--urls-file`, `--sitemap`, `--seed`, `--ignore-robots`, `--user-agent`, `--locale`, `--timeout`, `--concurrency`, `--delay`, `--browser-channel`) and runs the same discovery and sample, so with the same options and seed `scan` scans the same pages in the same order. The list is a URL file, with the reasons, a header with the seed and the pages found and fetched, and the pages left out, as `#` comments, which `scan --urls-file` reads back to scan exactly those pages; `--json` writes the pages and the `discovery` object instead, and `--out <file>` writes to a file. Progress goes to standard error only. Exit code 3 when no page can be found. See `docs/discovery.md`.
- `discoverPages(options)` in the library: the pages and the `discovery` object a scan with the same options would have, from the code `scan` uses.

## 1.1.0 - 2026-12-28

### Added

- The audit file, `schema/audit.v1.json` (audit schema `1.0.0`, versioned apart from the results schema), for the Acessivo Audit extension: the audit details, the WCAG version, level and profiles, the pages with their sample reasons, gates and links to scanned pages, runs of the checks in the auditor's browser as results model states, the auditor's result per page and success criterion, processes as ordered steps, findings with elements, evidence and fingerprints, reviews of automated results, results for requirements outside WCAG, the auditor's outcome per standard with a summary, the retest of an earlier audit, the evidence files, and the scan it started from in the results model. See `docs/audit.md`.
- Manual audit reports: `report.html`, `report.md` and `findings.csv` from an audit file, with the auditor's outcome and summary, results by success criterion, findings by criterion and by page, automated results by what the auditor decided (confirmed, passed on review, not reviewed) and those rejected in an appendix, pages and processes, method and environment, and the retest comparison. An audit with gaps (criteria not tested, automated results not reviewed, requirements not checked, no outcome) gets a report marked as a draft.
- `acessivo-scanner report <file>`: the manual audit report from an `audit.json`, or a scan's reports and manual guidelines written again from its `results.json`, with `--out`, `--formats`, `--no-manual` and `--json`.
- `@acessivo/scanner/core` exports the audit file types, `checkAudit`, `auditView` (the merged automated results of each page, from the scan and the browser, and everything the reports show), `auditPageIssues`, `auditPageCriteria` and the audit report writers (`renderAuditReports`, `renderAuditHtml`, `renderAuditMarkdown`, `renderAuditCsv`, `renderAuditJson`); `@acessivo/scanner` exports `writeAuditReports`.

## 1.0.1 - 2026-12-28

### Fixed

- HTML snippets in reports no longer show what is in form fields: the values of inputs (other than the labels of input buttons) and options, and the text of text areas, are redacted, as well as password and hidden inputs and attributes that look like secrets, since signed-in pages show a person's own data in them. Snippets from the scanner's own checks (keyboard, layout, content, site and consent banner checks) are now redacted too, as axe-core and IBM Equal Access snippets already were. `redactHtml` in `@acessivo/scanner/core` does the same, so the Acessivo Audit extension can rely on it.

## 1.0.0 - 2026-12-28

The first stable release: milestone 3 (standards and laws, profiles, the page inventory, manual audit guidelines and the accessibility statement checks), and the groundwork for the Acessivo Audit browser extension.

### Added

- For the Acessivo Audit browser extension, which runs the checks in a person's own browser and writes its results in the scanner's model: states named `in-browser` or `in-browser-<words>`, with `label`, `zoom` and `signedIn` in `settings.states`; `discovery.mode` `in-browser`; `tool.scannerVersion`; and report footers that name the tool that wrote the results. `@acessivo/scanner/core` exports `IN_BROWSER_STATE`, `isStateName`, `isInBrowserState`, `toInventory` and `INVENTORY_MAX`, and `@acessivo/scanner/page/inventory` is the page inventory script as a plain function, to inject into a page without running code from strings. See `docs/core.md`.
- The read me and the documentation link to the Acessivo Audit extension.

- Draft templates in `manual/`: `report-template.md`, a manual audit report skeleton with the automated findings filled in and every criterion "to be tested"; and, with `uk-public-sector` or `eu-public-sector`, `statement-draft.md`, a draft accessibility statement in the GOV.UK or EU model structure listing the failures automation found, with every other part to complete after the audit.

- Accessibility statement checks: on desktop, pages that look like an accessibility statement are read for the items of the GOV.UK sample statement and the EU model statement (compliance status, standard and WCAG version, non-accessible content, dates of preparation and review, method, feedback and contacts, enforcement procedure), in seven languages, and the link lists of all pages are searched for links to a statement. Results in `statement`; with `uk-public-sector` or `eu-public-sector`, the "Standards and laws" section shows the findings with notes on what is missing or out of date, and `manual/standards.md` adds them to the statement requirements. Words in `data/statements.json`.

- Manual audit guidelines in `manual/` in the output folder: `README.md` (WCAG-EM steps, assistive technology and browsers to test with, the sample), `checklist.md` and `checklist.csv` (every criterion in scope with what automation found, what to check, how, pass and fail conditions and the pages to look at), one file per page in `pages/`, and `standards.md` with the requirements outside WCAG of the chosen standards. `--no-manual` leaves them out. The library exports `writeManual` and `renderManual`, and `@acessivo/scanner/core` exports `renderManual`, `manualData` and `manualCheck`. See `docs/manual.md`.
- Page inventory, on desktop: images, media, headings, landmarks, links, controls, form fields, widgets, pointer interactions, time limits, content on hover, documents, data tables and languages, in each page's desktop state as `inventory`.
- `data/manual.json`: what to check by hand for every WCAG 2.0, 2.1 and 2.2 success criterion.

- Profiles: `--profile` chooses the standards and laws to report on besides WCAG (`wcag22-aa`, the default, `uk-public-sector`, `uk`, `eu-eaa`, `eu-public-sector`, `us-508`, `us-ada` and `all`), combined with commas; the scan runs once at the highest WCAG version and level they need. Reports have a "Standards and laws" section: how each one uses WCAG, its scope and dates, what automation found for the criteria it includes with their clause numbers, its requirements outside WCAG to check by hand, and its sources. `acessivo-scanner profiles` and `acessivo-scanner standards` list them. The library takes `profiles` in the scan options, and `@acessivo/scanner/core` exports `profilesData`, `profile`, `selectProfiles` and `standardsResults`. See `docs/standards.md`.
- Standards and laws data (`data/standards.json`), checked against the primary sources on 28 December 2026: EN 301 549 V3.2.1, the European Accessibility Act, the Web Accessibility Directive, the UK Public Sector Bodies Accessibility Regulations 2018, the Equality Act 2010, Section 508, and ADA Titles II and III, each with its sources, scope, dates, the WCAG version and level it references, and its requirements outside WCAG as manual checklist items. The European Accessibility Act is a practical target until a harmonised standard is cited under it, and the Web Accessibility Directive leaves out 1.2.4 Captions (live), as EN 301 549 Table A.1 does. Not used in reports yet. The library exports `standardsData`, `standard`, `standardCriteria` and `clauseFor` from `@acessivo/scanner/core`. See `docs/data.md`.

### Changed

- Results schema `1.0.0`, stable: later 1.x versions only add to it, and a breaking change needs version 2 and a major release of the scanner. Before that, in `1.0.0-draft.14`: state names can be `in-browser` or start with `in-browser-`; states can have `label`, `zoom` and `signedIn`; `discovery.mode` can be `in-browser`; `tool.name` can name another tool, which adds `tool.scannerVersion`. Before that, in `1.0.0-draft.13`: `settings.profiles`, `standards`, `statement`, and the page inventory and statement facts (`inventory` and `statement` in page states) added.

## 0.2.0 - 2026-12-28

### Added

- Page and site checks, on desktop: `autoplay-audio` (1.4.2), `moving-content` (2.2.2, videos, marquees, long animations and carousels that change on their own), `skip-link-target` (2.4.1), `page-title-generic` (2.4.2), `page-language-mismatch` (3.1.1) and `language-of-parts` (3.1.2, for English, Portuguese, Spanish, French, German, Italian and Dutch); and, comparing the pages of the sample, `page-title-duplicate` (2.4.2), `consistent-navigation` (3.2.3) and `consistent-identification` (3.2.4). All need review. See `docs/checks.md`.
- Layout checks: on desktop, the page is checked at 320 CSS pixels wide (`reflow-scroll`, a failure when the page scrolls sideways unless only tables, images or code cause it, and `reflow-clipped`, 1.4.10), at 200 percent zoom (`resize-text-clipped`, 1.4.4) and with the WCAG text spacing (`text-spacing-clipped`, 1.4.12); on mobile, in landscape (`orientation-locked`, 1.3.4). Element screenshots are taken in the changed layout. See `docs/checks.md`.
- Keyboard walk: on desktop, the scanner presses Tab through each page (up to 150 stops) and records the focus order, with a numbered screenshot (`evidence/page-01-desktop-focus-order.png`) and `focusOrder` in `results.json`. New checks, reported as needing review: `keyboard-trap` (2.1.2), `focus-not-visible` (2.4.7), `focus-hidden-element` (2.4.7, 2.4.3), `focus-obscured` (2.4.11) and `pointer-only` (2.1.1). Only Tab is pressed, so nothing is activated. See `docs/checks.md`.
- Site-wide issues: an element a rule reports on more than one page, with the same selector and HTML (a header logo, a footer link), is reported once in a site-wide issue that lists its pages, instead of once per page. Reports have a "Site-wide issues" section, and each page lists the site-wide issues also on it. Page counts still include them. See `docs/compare.md`.
- `--baseline <results.json>` compares a scan with an earlier one of the same site: each issue is marked new, found before (with its new elements) or not compared, and the reports and terminal summary list the fixed issues. Only pages both scans covered are compared. With `--baseline`, `--fail-on` counts only failures with new elements, or on pages the baseline did not cover.
- `acessivo-scanner compare <before> <after>` compares two results files, with `--fail-on` and `--json`; the library exports `compare`. See `docs/compare.md`.
- `results.sarif`: the issues in SARIF 2.1.0, one run per engine and one result per element (a site-wide element on its first page, with its other pages as related locations, and `baselineState` with `--baseline`), with the scanner's stable fingerprints, for code scanning tools. Written by default; `--formats sarif` writes it alone. See `docs/sarif.md`.
- Page discovery: `scan` follows same-site links from the start pages (`--depth`, default 3), reads sitemaps (from `robots.txt`, `/sitemap.xml` or `--sitemap`), and chooses a sample of up to `--max-pages` pages (default 25) following W3C WCAG-EM: start and home pages, common pages (accessibility statement, contact, legal, search, sign-in), one page per template, navigation and footer links, then random pages. Each page records why it was chosen; `--seed` repeats the random part.
- `robots.txt` is respected by default, including `Crawl-delay`; `--ignore-robots` asks for confirmation, or takes `--yes`.
- `--include` and `--exclude` URL patterns. Links that look like actions (log out, delete) and links to files are never loaded as pages. More than 500 pages needs `--allow-many-pages`.
- Pages whose links are added by scripts are read again after their scripts run.
- Reports have a "Pages in the sample and why" section, with how pages were found, the templates found and the pages left out.
- Cookie banners and consent dialogs: the banner is found (OneTrust, Cookiebot, Didomi, Usercentrics, InMobi Choice, TrustArc, CookieYes, Osano, Complianz, iubenda, Termly and Sourcepoint, or by its look, in seven languages), audited once per state, and answered as a visitor who declines would, keyboard first (`--consent reject`, the default). `--consent accept` (asks for confirmation), `hide` and `leave` change that, and `--consent-selector` names the control. "Consent or pay" banners are never answered. New checks, reported as needing review: `consent-keyboard-reach`, `consent-keyboard-dismiss`, `consent-dialog-role` and `consent-background-hidden`. See `docs/consent.md`.
- `--dismiss` closes other pop-ups (newsletter, survey) after auditing them, keyboard first.
- Pages covered by a pop-up: when a pop-up covers at least half of the screen, or a modal dialog holds focus, while a page is audited, the page is marked "covered by a pop-up" with the pop-up's name and a screenshot. It is still audited.
- Pages behind a gate: a page that shows an age gate or a paywall (recognised by their wording in seven languages, from `data/gates.json`), a sign-in wall (a password field in a pop-up covering the page), that answers HTTP status 401, or that sends the scanner to a sign-in page, is marked "behind a gate" with the reason and a screenshot, and is not audited. Gates are never answered. A page sampled as the sign-in page that leads to one is audited there.
- Each state now keeps one browser context for the whole scan, so a consent choice carries to later pages.
- Browser fidelity: pages are loaded in the full Chromium build in its new headless mode, with `HeadlessChrome` replaced by `Chrome` in the user agent and matching client hints, so sites serve what a visitor gets. `--browser-channel chrome` or `msedge` uses an installed browser, and `--headed` a visible window. See `docs/browser.md`.
- `--locale` (default `en-GB`) sets the browser's languages, the `Accept-Language` header and formatting; `--timezone` (default the computer's) sets the time zone.
- Pages are scrolled to the end and back after loading, so lazily loaded content is audited; `--no-scroll` turns this off.
- `--engines axe,ibm` runs the IBM Equal Access Accessibility Checker engine next to axe-core, with the WCAG guideline of the scan. Its violations are failures, its potential violations and manual checks need review, and its recommendations are best practices. An element both engines report for the same criterion is reported once under the axe-core issue, with both messages and "Also found by". Off by default. See `docs/engines.md`.
- `--stealth` loads playwright-extra with puppeteer-extra-plugin-stealth, both optional peer dependencies, to remove the remaining signs of automation on sites you own or may test; the scanner keeps its own user agent and languages. `--browser-plugin` loads other playwright-extra plugins; CAPTCHA solving plugins are refused. Both ask for confirmation, and only tested versions are accepted. In the library, `launch` starts your own browser. See `docs/browser.md`.
- Blocked pages: a page that answers 403 or 429, or that looks like a bot challenge, is marked blocked with the reason and a screenshot, and is not audited. Reports and the terminal summary list blocked pages with advice.
- States: each page is scanned on desktop and, by default, as an Android phone (Pixel 7 viewport, touch and mobile user agent). `--states` adds the dark colour scheme (`dark`), reduced motion (`reduced-motion`) and forced colours (`forced-colors`), or `all`, or `none` for desktop only. An issue found in several states is reported once with the states it was found in, and each page has a result and a screenshot per state. See `docs/states.md`.
- `@acessivo/scanner/core`: the WCAG data, the results model, fingerprints, redaction, axe-core result normalization and the report writers, with no Node.js or Playwright imports, for use in browsers and browser extensions. Data files are given with `provideData`, and are published as `@acessivo/scanner/data/*`, with the schema as `@acessivo/scanner/schema/*`. See `docs/core.md`.
- `renderReports` returns the contents of each report file instead of writing it; `writeReports` uses it.

### Changed

- URLs on the command line are now start pages to follow links from. Use `--depth 0` to scan only the URLs given, as before; a `--urls-file` alone is still scanned as a list.
- The default desktop viewport is now 1366 by 768 CSS pixels, with a matching screen size.
- Results schema `1.0.0-draft.10`: page states have `focusOrder`. Before that, in `1.0.0-draft.9`: site-wide issues and their elements have `pages`; with a baseline, issues have `baseline` and results have `comparison`. Before that, in `1.0.0-draft.8`: `settings.engines` lists the engines run, and issues can have `alsoFoundBy`. Before that, in `1.0.0-draft.7`: `browser` has `stealth` and `plugins`, and `channel` can be `custom`. Before that, in `1.0.0-draft.6`: pages and states can be `gated`, with the kind of `gate`; states have `covered` when a pop-up covered the page; `summary.pagesGated` and `summary.pagesCovered` count them. Before that, in `1.0.0-draft.5`: `consent` records the cookie banner found in each state and how it was dealt with; `settings.consent` the consent mode; issues in a banner or pop-up have a `component`. Before that, in `1.0.0-draft.4`: `browser` has `channel` and `headless`; `settings` has `locale`, `timezone` and `scroll`; states have a `screen` size; pages and states can be `blocked`; `summary.pagesBlocked` counts blocked pages. Before that, in `1.0.0-draft.3`: pages have `reasons` and a result per state (`states`, which replaces the page's `state`, `screenshot` and `scannedAt`); issues and their elements have `states` instead of `state`; `settings.states` records how the browser was set up for each state; `summary.statesFailed` counts states that could not be scanned; and results have a `discovery` object.
- Issue fingerprints include the outcome, so a failure and an item needing review from the same rule on the same page no longer share one, and no longer include the state.
- Screenshots are named after the state: `page-01-desktop.png`, `page-01-mobile-image-alt-1.png`.
- `issues.csv` has a `states` column instead of `state`, a `pages` column with every page of a site-wide element, and a `baseline` column.
- The tests run at most four test files at once, since each starts its own browser.

## 0.1.0 - 2026-12-27

### Added

- Repository setup: license, read me and community files.
- Tooling: TypeScript, ESLint, Prettier and Vitest, with a commit message check.
- Continuous integration on Linux and Windows with Node.js 24 and 26, CodeQL and Dependabot.
- Fixture site with known accessibility issues, served locally for the tests (`npm run fixtures` to browse it).
- WCAG 2.0, 2.1 and 2.2 success criteria data (`data/wcag.json`), and the mapping of axe-core rules to success criteria (`data/axe-rules.json`), generated from axe-core with reviewed corrections.
- Library API: `scan()` loads each page in headless Chromium, runs the axe-core rules for the chosen WCAG version and level, and records every issue with its success criteria, selector, XPath, HTML snippet (with secrets redacted) and screenshots; `writeReports()` writes `results.json`, `issues.csv` and `report.md`.
- Results model with a JSON Schema (`schema/results.v1.json`, a draft until 1.0.0). Success criteria are reported as failures found, needs review, no failures found by automation, or not tested by automation; never as passed.
- Every report starts with the scope disclaimer.
- `acessivo-scanner scan <url...>` command: scans a list of URLs (also from `--urls-file`), writes the reports, screenshots and `scan.log` to a new folder, prints one plain line per page and a summary, and exits with 0, 1 (failures at or above `--fail-on`), 2 (invalid usage) or 3 (scan could not complete). `--json` prints a machine readable summary.
- `report.html`: a self-contained HTML report with the summary, every success criterion in scope and its result, each issue with its evidence, the pages and the environment. It is tested with axe-core in light and dark colour schemes and for reflow at 320 CSS pixels.
- Release workflow: version tags publish to npm with provenance through trusted publishing, and create the GitHub release.

### Fixed

- The commit message check no longer rejects lines such as "generated by a script"; it rejects "generated with" or "generated by" lines only when they name an AI tool.
