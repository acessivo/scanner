# Manual audit guidelines

Automated tools find only some accessibility issues. Every scan also writes a plan for checking the rest by hand, in `manual/` in the output folder, so an auditor or the site's own team knows what to check, on which page and on which elements. `--no-manual` leaves it out; the library writes it with `writeManual(results, outDir)`, or returns the files as strings with `renderManual(results)`.

## Files

- `README.md`: how to use the guidelines, following the W3C WCAG-EM steps (scope, explore, sample, evaluate, report), the assistive technology and browser combinations to test with, the pages in the sample, and what the guidelines do not cover.
- `checklist.md`: every success criterion in scope, grouped by principle and guideline, each with what automation found (with the issue numbers), what to check, how (keyboard, screen reader, zoom, contrast analyser, code inspection and so on), the pass and fail conditions, the pages to look at, links to the W3C Understanding and How to Meet documents, and a result line to fill in.
- `checklist.csv`: the same checklist, one row per criterion and scanned page, with what automation found on that page and empty result and notes columns, for a spreadsheet.
- `pages/<number>-<slug>.md`: one file per scanned page, listing what it contains with the criteria to check on each (see below).
- `standards.md`: only with a profile that has standards or laws: their requirements outside WCAG, each with when it applies, what to check, what the scanner found about the accessibility statement, and a result line.
- `report-template.md`: a draft manual audit report, titled as a draft: the audit's scope and sample, the automated findings, every criterion "to be tested" with the issues automation found for it, the requirements outside WCAG, and the parts to complete after the audit.
- `statement-draft.md`: only with `uk-public-sector` or `eu-public-sector`: a draft accessibility statement in the structure of the GOV.UK sample statement or the EU model statement (both with both profiles), with the failures automation found listed as known non-accessible content and every other part in square brackets, to complete after the audit. It never says the site complies: the compliance status is left for the auditor.

"No failures found by automation" is never a pass: the rules test only part of each criterion.

## The page inventory

On desktop, the scanner lists what each page contains, kept in `results.json` under each page's desktop state as `inventory` (at most 200 items of each kind, with the totals in `counts`):

- images, with their alt text (or none), whether they are marked as decorative, their size, and whether they are in a link or button (1.1.1, 1.4.5);
- video, audio and embedded players, with their tracks, controls and whether they play on their own (1.2, 1.4.2, 2.2.2);
- the heading outline (1.3.1, 2.4.6) and landmarks (1.3.1, 2.4.1);
- links, with links that have the same name but go to different places and links that open a new window marked (2.4.4, 2.4.9);
- buttons and other controls, with those whose name does not include their visible text marked (4.1.2, 2.5.3);
- form fields, with their label, required state, autocomplete value, instructions and placeholder (1.3.1, 1.3.5, 3.3.2), and prompts to submit with errors, look for redundant entry and check sign-in (3.3.1, 3.3.3, 3.3.7, 3.3.8);
- the focus order from the keyboard walk, with its screenshot (2.4.3, 2.4.7);
- dialogs, menus, tabs, disclosures, carousels and live regions (4.1.2, 4.1.3);
- drag and drop, sliders, canvases and custom touch handling, and the target size issues (2.5.1, 2.5.7, 2.5.8);
- meta refresh and wording about time limits (2.2.1), and tooltips and descriptions shown on hover or focus (1.4.13);
- the colour and contrast issues of the page (1.4.1, 1.4.3, 1.4.11);
- data tables (1.3.1), and the page language and passages in other languages (3.1.1, 3.1.2);
- links to PDF, office and other documents, for a separate document audit (EN 301 549 clause 10 with an EU profile).

Names are worked out in a simplified way, close to the accessible name a browser computes but not the same; check them with a screen reader.

## Working through the guidelines in a browser

The [Acessivo Audit extension](https://github.com/acessivo/extension) opens the output folder and turns these guidelines into a guided audit in the browser: the same checks and inventory, each element highlighted on the live page, and results recorded per page and criterion. It also takes the inventory of pages the scanner could not reach, with the same script (see [using the scanner in a browser](core.md#the-page-inventory-in-a-browser)).

## The checks data

The "what to check", "how", "pass" and "fail" texts are in `data/manual.json`, one entry per success criterion, with the parts of the page inventory that help with it. They summarise the W3C Understanding documents, which remain the reference. See [the data files](data.md).
