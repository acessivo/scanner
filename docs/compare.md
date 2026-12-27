# Site-wide issues and comparing scans

## Site-wide issues

Many issues come from the parts of a site every page shares: a logo without a text alternative in the header, a footer link without text, a search field without a label. Reported once per page, they would fill a report with copies of the same issue.

So, when a rule reports the same element on more than one page, the scanner reports it once, in a site-wide issue:

- The same element means the same selector (with generated hashes in class names and ids ignored) and the same HTML. Both must match, so text that only sits at the same place in the layout on two pages is not taken for one element.
- Each site-wide issue holds every shared element of one rule and outcome (and component, for cookie banners and pop-ups), with the pages each element is on (`pages` in `results.json`). The issue's `page` and `pageUrl` are its first page.
- The first page's evidence is kept: HTML snippet, screenshot and message.
- Elements found on only one page stay in that page's issue. A page issue whose elements were all shared is left out.
- Site-wide issues come first in the reports, in a "Site-wide issues" section, and each page in "Issues by page" lists the site-wide issues also on it.
- The counts of each page still include its shared elements, since they are failures on that page too. The summary counts each site-wide issue once.
- In `issues.csv`, the `pages` column lists every page of an element. In `results.sarif`, a site-wide element is located on its first page, with its other pages as related locations.

A site-wide issue's fingerprint has no page address, so it stays the same when the sample changes.

## Comparing scans

`--baseline previous/results.json` compares a scan with an earlier scan of the same site, and `acessivo-scanner compare before/results.json after/results.json` compares two saved scans. In the library, `compare(before, after)` returns the same comparison.

Elements are matched by rule, outcome, success criteria, component, selector (normalized as above) and page address (path and query, not the host, so a staging and a live site can be compared). A site-wide element counts once on each of its pages, so an issue that becomes site-wide in a larger sample still matches the same elements in the baseline.

Only pages both scans covered are compared: a page in the random part of one sample but not the other, or a page that was blocked or behind a gate in one scan, says nothing about what changed. Use `--seed` with the seed of the earlier scan, or `--urls-file`, to scan the same pages.

Each issue of the later scan gets one of these statuses (`baseline` in `results.json`):

- New: none of its elements were reported in the baseline.
- Found before: some or all of its elements were reported in the baseline. `newElements` counts the ones that were not.
- Not compared: it is only on pages the baseline did not cover.

Fixed issues are the baseline issues with none of their elements reported any more on the pages both scans covered. They are listed in the reports, the terminal summary and `comparison.fixed`.

The comparison notes differences that make it less exact: another WCAG version or level, other states or engines, other engine versions (rule changes can look like site changes) or another version of the scanner.

### In a build

With `--baseline`, `--fail-on` counts only WCAG failures with new elements, and failures on pages the baseline did not cover, so a build fails on regressions rather than on issues already known. `compare --fail-on` works the same way. Without a baseline, `--fail-on` counts every failure, as before.

```sh
acessivo-scanner scan https://staging.example.com/ --urls-file pages.txt \
  --baseline main/results.json --fail-on serious
```
