# Data maintenance

Standards data lives in `data/` as JSON, so it can be corrected by pull request without touching the scanner. Every file names its sources and, where it is written by hand, the date it was last reviewed.

## WCAG success criteria

`data/wcag.json` lists every success criterion of WCAG 2.0, 2.1 and 2.2: number, name, level, principle, guideline, the version that introduced it, the version that removed it (only 4.1.1 Parsing, removed in 2.2), and links to its Understanding document and to How to Meet WCAG.

When you change it:

1. Check the change against the W3C Recommendation and its errata, and cite them in the pull request.
2. Update `lastReviewed`.
3. Run `npm test`: the tests check the number of criteria per version and level against the published totals.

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
