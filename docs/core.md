# Using the scanner's model and reports in a browser

`@acessivo/scanner/core` is the part of the package that runs anywhere JavaScript runs, including browser extensions and web pages. It has no Node.js or Playwright imports. The Acessivo Audit browser extension uses it so that its results match the scanner's.

It holds:

- The WCAG data: `criterion`, `criteriaInScope`, `criterionName`, `compareCriteria`, `wcagData`.
- The axe-core rule mapping: `axeRule`, `selectAxeRules`, `axeRulesData`.
- The results model: its types, `RESULTS_SCHEMA_VERSION`, `IMPACTS`, `STATE_NAMES` and `DISCLAIMER`.
- Turning an axe-core run into issues: `toPageIssues` (from the object `axe.run()` resolves with), `mergeStates`, and `placeIssues`, which adds the page and the fingerprints.
- Fingerprints and redaction: `issueFingerprint`, `nodeFingerprint`, `normalizeSelector`, `redactHtml`. Fingerprints are the same as the scanner's, so results from both can be compared.
- Summaries: `criteriaResults`, `summarize`, `orderIssues`.
- Site-wide issues and comparing scans: `groupSiteWide`, `compare`, `withComparison` and `asComparableResults` (see [site-wide issues and comparing scans](compare.md)).
- The report writers, which return the contents of each file instead of writing it: `renderReports` (all formats or the ones chosen, as `{ format, file, content }`), and `renderHtml`, `renderMarkdown`, `renderCsv`, `renderJson`, `renderSarif`.

## Data files

In Node.js the data files are read from the package's `data/` folder when first needed. In a browser there is no file system, so import them with your bundler and pass them to `provideData` before anything else:

```ts
import { criterion, provideData } from '@acessivo/scanner/core';
import axeRules from '@acessivo/scanner/data/axe-rules.json';
import wcag from '@acessivo/scanner/data/wcag.json';

provideData({ 'wcag.json': wcag, 'axe-rules.json': axeRules });
criterion('2.4.11'); // Focus Not Obscured (Minimum)
```

To use the standards and laws and the profiles (`standardsData`, `selectProfiles`, `standardsResults`), also pass `standards.json` and `profiles.json` from `@acessivo/scanner/data/`.

A function that needs a data file that was not given throws an error naming it. The results schema is published too, as `@acessivo/scanner/schema/results.v1.json`.

## Writing reports to files in Node.js

`writeReports` from `@acessivo/scanner` writes what `renderReports` returns into a folder. Use `renderReports` directly to put the reports somewhere else, such as a zip file or a download.
