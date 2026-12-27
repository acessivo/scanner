# Rule engines

The scanner checks pages with rule engines: libraries that test the page's code against rules mapped to WCAG success criteria. axe-core always runs. The IBM Equal Access Accessibility Checker engine can run next to it.

## axe-core

[axe-core](https://github.com/dequelabs/axe-core) (Mozilla Public License 2.0) is the primary engine. The rules it runs are chosen from the WCAG version and level of the scan, using the mapping in `data/axe-rules.json` (see [data maintenance](data.md)). Its violations are failures; its "incomplete" results are reported as "needs review". Rules tagged as best practices run only with `--best-practices`.

## IBM Equal Access

`--engines axe,ibm` (or `engines: ['axe', 'ibm']` in the library) also runs the [IBM Equal Access Accessibility Checker engine](https://github.com/IBMa/equal-access/tree/master/accessibility-checker-engine) (`accessibility-checker-engine`, Apache 2.0). It is off by default: scans took 30 to 65 percent longer with it in the tests made before deciding, and most of what it adds needs review or, on layout tables, is likely to be a false positive.

- Rules: the engine's guideline for the WCAG version of the scan (`WCAG_2_0`, `WCAG_2_1` or `WCAG_2_2`), which covers levels A and AA. For level A scans, only rules mapped to level A criteria count; for level AAA scans, the AA rules run, since the engine has no AAA guideline.
- Outcomes: violations are failures; potential violations and manual checks are "needs review"; recommendations are best practices, reported only with `--best-practices`.
- Impact: the engine has none, so the scanner derives it from the engine's toolkit level: level 1 is serious, 2 moderate and 3 minor.
- Rule documentation: each issue links to the IBM rule page in the dated archive that matches the installed engine version.

## Merging results

An element that both engines report for the same success criterion is reported once, under the axe-core issue:

- the IBM message is added to the element's "what to fix or check" text, after the axe-core one;
- the IBM rule is listed as "Also found by" in the reports (`alsoFoundBy` in `results.json`).

This happens only when the axe-core outcome is at least as strong: an axe-core failure absorbs an IBM "needs review", but an IBM failure is never hidden under an axe-core "needs review". Elements only IBM reports, and elements both report for different criteria, stay in IBM's own issues. Best practices are never merged.

Elements are matched in the page: an element IBM reports that axe-core also reported gets axe-core's selector, so the same element is recognised in every state.

`scan.log` records how many elements were merged and how many IBM reported alone, and the time spent in each engine.

## Limits

- IBM runs on the page audit only, not on the separate audits of a cookie banner or a pop-up named with `--dismiss`.
- Elements inside iframes and shadow roots are matched by their path, so an element both engines report there may be listed twice.
- Engine versions are pinned and recorded in every report. Updating an engine is a release of its own, with the rule changes in the changelog.
