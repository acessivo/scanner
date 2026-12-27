# SARIF output

`results.sarif` holds the issues in [SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html), the format code scanning tools such as GitHub code scanning read. It is written with the other reports; `--formats sarif` writes it alone.

## What is in it

- One run per engine that ran (axe-core, IBM Equal Access, and the scanner's own checks when they report something), each with the engine's name, version and rules. A run with no results is still written, so a clean scan can close earlier alerts.
- One result per element with an issue, so each element can be tracked, dismissed or fixed on its own.
- Level: failures are `error`, items needing review are `warning`, and best practices are `note`. Rules carry the same as `problem.severity`, `high` precision for failures and `medium` for items needing review, and tags for filtering: `accessibility`, one `WCAG 1.1.1` tag per success criterion, and `best-practice`.
- Location: the page URL as the artifact, with line 1, since web pages have no source lines, and the element's HTML as the snippet. The element's CSS selector is the logical location.
- Fingerprints: `primaryLocationLineHash` is the scanner's own element fingerprint, which stays the same across scans of the same page, so code scanning recognises a result from one scan to the next. `acessivoIssue/v1` and `acessivoElement/v1` hold the issue and element fingerprints.
- Properties of each result: the issue number, page number, outcome, impact, criteria, states, the component (cookie banner or pop-up), the rules of other engines that also found the element, the XPath and the element screenshot path.

## Limits

- Code scanning tools are built for source files. Results point at page URLs, not files in a repository, so a tool may show them without a link to code.
- GitHub code scanning rejects a file with more than 25,000 results in a run. The scanner stops adding results to a run at that number and records how many it left out in the run's `resultsLeftOut` property.
