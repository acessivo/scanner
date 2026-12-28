# Audit files and manual audit reports

A manual audit, such as one recorded with the [Acessivo Audit browser extension](https://github.com/acessivo/extension), is saved as `audit.json`, with its screenshots in an `evidence` folder next to it. The format is owned by the scanner and published as a JSON Schema, [`schema/audit.v1.json`](../schema/audit.v1.json), so any tool can write or read it, and `acessivo-scanner report` turns it into a manual audit report.

## Writing the report

```sh
npx @acessivo/scanner report my-audit/audit.json
```

It writes `report.html`, `report.md` and `findings.csv` next to `audit.json`. An audit exported by the extension is a zip file: unzip it first. Options:

- `--out <dir>`: write somewhere else; the `evidence` folder is copied there, so screenshots still show.
- `--formats html,md,csv,json`: the formats to write. `json` writes `audit.json` again, formatted.
- `--json`: print what was written, and the audit's gaps, as JSON.

The same command writes a scan's reports and manual guidelines again from its `results.json`; it tells the two kinds of file apart by their contents.

## What the report holds

The report keeps what a person decided apart from what automation found:

- Outcome: the auditor's outcome for WCAG and for each standard of the chosen profiles (conforms, partially conforms, does not conform, or not assessed), with notes and their summary. The tools never decide it.
- Summary: the site, scope, auditor, date, sample, how many criteria pass, fail, do not apply or were not tested, the findings by severity, and the automated results by what the auditor decided.
- Retest, for a retest: the earlier audit's findings that were fixed, partly fixed, not fixed or not retested yet, and the new findings.
- Standards and laws: for each, the auditor's results for the criteria it includes, its requirements outside WCAG with the auditor's results, and its sources. Not legal advice.
- Results by success criterion: the auditor's result across the sample, the findings, and what automation found, worded so it is never read as a pass. A criterion fails when it fails on any page, is not tested while any page has no result, passes when it passes on at least one page and does not apply on the others, and does not apply when it applies on none.
- Findings: each failure the auditor recorded, by criterion and then severity, with its pages (site-wide when on more than one), the assistive technology and browser it was found with, what is wrong, who is affected, steps to reproduce, the recommendation, a screen reader transcript, the elements with their redacted HTML, and screenshots with the auditor's descriptions as text alternatives.
- Results by page: the counts, findings, automated results and the auditor's notes for each page in the sample.
- Automated results: those confirmed as findings, those that passed on review, and those nobody reviewed, each saying whether it came from the scan, from checks in the auditor's browser, or both. Results rejected as false positives are in an appendix with the reason.
- Pages and processes: every page, in the sample or not, with why it was chosen, how it was reached (for example behind a sign-in), and the automated checks run on it; and each process as its steps in order.
- Method and environment: the test environment, the tools and versions, the scan, and every run of the checks in the browser with how the browser was set up.

An audit with gaps gets a report marked as a draft at the top, listing them: criteria with no result on pages in the sample, automated results nobody reviewed, requirements outside WCAG with no result, a missing outcome, and earlier findings not retested.

`findings.csv` has one row per finding, in the report's order, with its criteria, severity, pages, selectors, texts, whether it confirms an automated result, its evidence files, its fingerprint and, in a retest, where it stands.

## The audit file

Version 1 of the audit schema is versioned apart from the results schema: later 1.x versions only add to it. An audit file holds:

- `schemaVersion`, and `tool`: the tool that wrote it, with the scanner version it used.
- `details`: site name, base addresses, what is in and out of scope, the auditor, the date, the test environment, and whether it may hold personal data.
- `selection`: the profiles, WCAG version and level, and whether best practices were checked.
- `pages`, in order (reports number them from 1): address, title, how the page was reached and its gates (`sign-in`, `paywall`, `earlier-steps`), whether it is in the sample and why, in W3C WCAG-EM terms (`common`, `essential`, `template`, `process`, `random`, `other`), `scanPage` when it is a page of the scan, the runs of the checks in the browser, and the auditor's result for each criterion (`pass`, `fail`, `not-applicable`, `not-tested`) with notes.
- Each run is a state of the results model (`in-browser` or `in-browser-<words>`, with its `stateInfo`), with the engine, the rules that applied, the issues before they are placed on the page, frames not checked and the page inventory.
- `processes`: complete processes as ordered steps, each a page of the audit with a name.
- `findings`: criteria, pages, elements, title, texts, severity, evidence, `fromIssue` when it confirms an automated result, and `fingerprint`, built like the scanner's, to match it in a retest.
- `reviews`: what the auditor decided about each automated result on each page, by fingerprint: `confirmed` (with the finding), `rejected` (with the reason) or `passed`.
- `requirements`: the auditor's results for the requirements of the chosen standards outside WCAG (`met`, `not-met`, `not-applicable`, `not-tested`).
- `evidence`: each file in the `evidence` folder, with its type, whether it went through redaction, its description and the page it was taken from. Findings, elements and steps point to evidence by id.
- `outcome`: the auditor's outcome per target (`wcag` or a standard's id) and summary.
- `retest`: the earlier audit, and where each of its findings stands.
- `scan`: the scan the audit started from, its `results.json` whole (results schema version 1), and the evidence ids of its screenshots by path.

The automated results of a page are worked out from the file, not stored twice: the issues of its scanned page and of every run in the browser, merged by fingerprint as the scanner merges states. A page linked to a scanned page fingerprints its browser results with the scanned page's address, so the two match. In a browser, `auditView` and `auditPageIssues` from `@acessivo/scanner/core` give the same results the reports use (see [using the scanner in a browser](core.md)).
