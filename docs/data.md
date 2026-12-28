# Data maintenance

Standards data lives in `data/` as JSON, so it can be corrected by pull request without touching the scanner. Every file names its sources and, where it is written by hand, the date it was last reviewed.

## WCAG success criteria

`data/wcag.json` lists every success criterion of WCAG 2.0, 2.1 and 2.2: number, name, level, principle, guideline, the version that introduced it, the version that removed it (only 4.1.1 Parsing, removed in 2.2), and links to its Understanding document and to How to Meet WCAG.

When you change it:

1. Check the change against the W3C Recommendation and its errata, and cite them in the pull request.
2. Update `lastReviewed`.
3. Run `npm test`: the tests check the number of criteria per version and level against the published totals.

## Standards and laws

`data/standards.json` lists the standards and laws reported next to WCAG: EN 301 549 V3.2.1, the European Accessibility Act, the Web Accessibility Directive, the UK Public Sector Bodies Accessibility Regulations 2018, the Equality Act 2010, Section 508, and ADA Titles II and III. Each entry has:

- its primary `sources`, `scope` (who and what it applies to, and its exceptions) and key `dates`;
- `wcag`: the WCAG version and level it references, and its `role`: `conformance` (it requires them), `presumption` (meeting the `standard` named is presumed to meet it) or `practical-target` (it sets no technical standard, or none is cited yet, as for the European Accessibility Act; never reported as a conformance target). `clauseFormat` gives the standard's own number for a criterion, such as `9.{criterion}` for EN 301 549 clause 9, and `excludedCriteria` lists criteria of the version and level that it leaves out, such as 1.2.4 Captions (live) for the Web Accessibility Directive;
- `requirements`: what it asks for outside WCAG, each with when it applies and what to check, for the manual checklist;
- `status`, `lastReviewed` and `reviewNotes`: an entry is `draft` until it has been checked against every primary source, then `reviewed`; `reviewNotes` says what to check again at the next review. Every entry was reviewed on 28 December 2026.

When you change it:

1. Check the change against the primary source (the Official Journal, legislation.gov.uk, eCFR or the Federal Register, ETSI) and cite it in the entry's `sources` and in the pull request. Secondary sources can point to a change, but not confirm it.
2. Update the entry's `lastReviewed`, and the file's.
3. Before each release, check the dates that are known to move, listed in `reviewNotes` (for example the ADA Title II compliance dates).
4. Run `npm test`: the tests check sources, dates, references between entries, unique requirement ids, and the clause numbering of EN 301 549.

## Profiles

`data/profiles.json` lists the profiles for `--profile`: each one's WCAG version and level (the lowest the scan runs at) and the ids of its standards in `data/standards.json`. The tests check that every id is known and that no profile scans below the WCAG version of its standards. See [standards and laws](standards.md).

## Manual checks

`data/manual.json` has, for every success criterion in `data/wcag.json`, what to check by hand, how (`methods`), the pass and fail conditions, and the parts of the page inventory that help (`inventory`). The texts are written for the file and summarise the W3C Understanding documents. When you change them, check against the Understanding document and update `lastReviewed`; the tests check that every criterion has an entry and that every method and inventory part is defined. See [manual audit guidelines](manual.md).

## Accessibility statements

`data/statements.json` has the words that name an accessibility statement in a title, heading, link or address, and the wording of each item of the GOV.UK sample statement and the EU model statement, as regular expressions, in seven languages. Add a language or a phrasing by adding to the patterns, with a test in `src/checks/statement.test.ts`. See [the scanner's own checks](checks.md#accessibility-statement).

## Cookie banners

`data/consent.json` lists the consent management platforms the scanner recognises (banner, reject and accept controls, documented functions, paid alternatives to consent) and the words used to recognise banners and their choices in seven languages.

When you change it:

1. Cite the platform's own documentation where it exists, and otherwise a maintained rule set (DuckDuckGo autoconsent or Consent-O-Matic), in the platform's `sources`.
2. Update `lastReviewed`.
3. Run `npm test`: the tests check that every platform has a banner, sources and choices, and that every language has its three word lists.

## Age gates, paywalls and sign-in walls

`data/gates.json` holds what the scanner uses to recognise pages behind a gate: phrases of age gates and paywalls in seven languages, the path segments of sign-in pages (such as `login` or `entrar`), and the hosts of identity providers. Phrases are whole sentences, since a single word such as "subscribers" also appears in teasers and badges on ordinary pages.

When you change it:

1. Prefer phrases seen on real gates over guesses, keep them lower case, and avoid anything an ordinary page could say next to a link or button.
2. Update `lastReviewed`.
3. Run `npm test`: the tests check that every language has both lists, and the fixture pages check what is and is not a gate.

## axe-core rule mapping

`data/axe-rules.json` maps each axe-core rule to the success criteria it tests. It is generated from the tags of the installed axe-core version; do not edit it by hand.

- After updating axe-core, run `npm run data:axe` and review the diff: it shows which rules were added, removed or mapped to other criteria. Describe those changes in the changelog.
- To correct a mapping, add an entry to `data/axe-rules.overrides.json` with the rule id, the corrected `criteria`, a `reason` and a `source`, then run `npm run data:axe`.
- `npm run data:check` (and the tests) fail when the file is out of date.

Experimental and deprecated rules are never run. Rules tagged as best practices, with no success criterion, run only when asked and are reported apart from WCAG results.
