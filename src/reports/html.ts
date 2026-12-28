import { criterion } from '../data/wcag.js';
import type { CriterionResult, Issue, PageResult, ScanResults } from '../model/types.js';
import {
  criterionLabel,
  discoveryFacts,
  BLOCKED_ADVICE,
  COVERED_ADVICE,
  GATED_ADVICE,
  baselineText,
  comparisonFacts,
  componentLabel,
  consentFacts,
  fixedText,
  pagesText,
  SITE_WIDE_INTRO,
  browserText,
  environmentFacts,
  footerText,
  foundInText,
  impactLabel,
  outcomeLabel,
  plural,
  pageNotAuditedText,
  reasonsText,
  scopeLabel,
  siteLabel,
  stateLabel,
  stateResultText,
  statesText,
  stateSetup,
  STANDARDS_INTRO,
  standardCountsText,
  standardCriterionLabel,
  standardKindText,
  standardWcagText,
  requirementFinding,
  requirementText,
  STATEMENT_INTRO,
  statementFacts,
  STATUS_LABELS,
  templateText,
  utc,
} from './text.js';

/** Escapes text for HTML element content and quoted attribute values. */
export function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** A link, only for http and https URLs; anything else is shown as text. */
export function link(text: string, url: string): string {
  return /^https?:\/\//i.test(url) ? `<a href="${esc(url)}">${esc(text)}</a>` : esc(text);
}

/** A path in the output folder, as a relative URL. */
export function fileHref(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

export const CSS = `
:root {
  color-scheme: light dark;
  --text: #1a1a1a;
  --muted: #4a4a4a;
  --bg: #ffffff;
  --panel: #f3f4f6;
  --border: #6b6b6b;
  --link: #0b57d0;
  --focus: #0b57d0;
  --fail: #a50e0e;
  --review: #7a4a00;
  --code-bg: #f3f4f6;
}
@media (prefers-color-scheme: dark) {
  :root {
    --text: #ececec;
    --muted: #c4c4c4;
    --bg: #121212;
    --panel: #1f1f1f;
    --border: #9a9a9a;
    --link: #8ab4f8;
    --focus: #8ab4f8;
    --fail: #ff9e9e;
    --review: #ffcf70;
    --code-bg: #1f1f1f;
  }
}
* { box-sizing: border-box; }
html { font-size: 100%; }
body {
  margin: 0;
  font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  line-height: 1.5;
  color: var(--text);
  background: var(--bg);
}
.wrap { max-width: 72rem; margin: 0 auto; padding: 1rem; }
a { color: var(--link); text-underline-offset: 0.15em; }
a:focus-visible, [tabindex]:focus-visible {
  outline: 3px solid var(--focus);
  outline-offset: 2px;
}
.skip-link {
  position: absolute;
  left: 0.5rem;
  top: -10rem;
  padding: 0.5rem 1rem;
  background: var(--bg);
  border: 2px solid var(--focus);
}
.skip-link:focus { top: 0.5rem; }
h1, h2, h3, h4 { line-height: 1.25; }
h2 { margin-top: 2.5rem; border-bottom: 1px solid var(--border); padding-bottom: 0.25rem; }
h3 { margin-top: 2rem; }
h4 { margin-top: 1.5rem; }
.notice {
  border: 2px solid var(--border);
  border-left-width: 0.5rem;
  background: var(--panel);
  padding: 0.75rem 1rem;
}
dl.facts { display: grid; grid-template-columns: max-content 1fr; gap: 0.25rem 1rem; }
dl.facts dt { font-weight: 600; }
dl.facts dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
li { overflow-wrap: anywhere; }
@media (max-width: 40rem) {
  dl.facts { grid-template-columns: 1fr; }
  dl.facts dd { margin-bottom: 0.5rem; }
}
.table-scroll { overflow-x: auto; }
table { border-collapse: collapse; width: 100%; }
caption { text-align: left; font-weight: 600; padding: 0.5rem 0; }
th, td { border: 1px solid var(--border); padding: 0.375rem 0.5rem; text-align: left; vertical-align: top; }
th { background: var(--panel); }
td { overflow-wrap: anywhere; }
.status-fail { color: var(--fail); font-weight: 600; }
.status-needs-review { color: var(--review); font-weight: 600; }
pre {
  background: var(--code-bg);
  border: 1px solid var(--border);
  padding: 0.5rem 0.75rem;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 0.9375rem;
}
code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
ol.elements > li { margin-bottom: 1.5rem; }
figure { margin: 0.5rem 0; }
figure img { max-width: 100%; height: auto; border: 1px solid var(--border); }
figcaption { color: var(--muted); font-size: 0.9375rem; }
footer { margin-top: 3rem; border-top: 1px solid var(--border); padding-top: 1rem; }
@media print {
  .skip-link, nav.toc { display: none; }
  a { color: inherit; }
  h2, h3, h4 { break-after: avoid; }
  li, tr, figure, pre { break-inside: avoid; }
}
`;

function facts(items: [string, string][]): string {
  return `<dl class="facts">${items
    .map(([term, value]) => `<dt>${esc(term)}</dt><dd>${value}</dd>`)
    .join('')}</dl>`;
}

function table(id: string, caption: string, head: string[], rows: string[][]): string {
  // A scrollable region must be focusable for keyboard users, and named.
  return `<div class="table-scroll" role="region" aria-labelledby="${id}" tabindex="0"><table>
<caption id="${id}">${esc(caption)}</caption>
<thead><tr>${head.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>
<tbody>
${rows.map((r) => `<tr>${r.map((cell, i) => (i === 0 ? `<th scope="row">${cell}</th>` : `<td>${cell}</td>`)).join('')}</tr>`).join('\n')}
</tbody></table></div>`;
}

function issueRefs(ids: number[]): string {
  return ids.map((id) => `<a href="#issue-${String(id)}">issue ${String(id)}</a>`).join(', ');
}

function criterionRow(c: CriterionResult, results: ScanResults): string[] {
  const ids = results.issues
    .filter((i) => !i.bestPractice && i.criteria.includes(c.id))
    .map((i) => i.id);
  return [
    link(criterionLabel(c.id, results).replace(/ \(level \w+\)$/, ''), c.understanding),
    esc(c.level),
    `<span class="status-${esc(c.status)}">${esc(STATUS_LABELS[c.status])}</span>`,
    ids.length > 0 ? issueRefs(ids) : 'None',
  ];
}

function issueHtml(issue: Issue, results: ScanResults, level = 4): string {
  const criteria =
    issue.criteria.length > 0
      ? issue.criteria
          .map((id) => {
            const c = criterion(id);
            return c ? link(criterionLabel(id, results), c.understanding) : esc(id);
          })
          .join('; ')
      : 'None (best practice, not a WCAG requirement)';
  const elements = issue.nodes
    .map((node, index) => {
      const n = `${String(index + 1)} of ${String(issue.nodes.length)}`;
      const parts = [
        `<p><strong>Element ${n}</strong></p>`,
        facts([
          ['Selector', `<code>${esc(node.selector)}</code>`],
          ...(node.xpath
            ? ([['XPath', `<code>${esc(node.xpath)}</code>`]] as [string, string][])
            : []),
          ...(node.states.length < issue.states.length
            ? ([['Found in', esc(`${statesText(node.states)} only`)]] as [string, string][])
            : []),
          ...(node.pages && issue.pages && node.pages.length < issue.pages.length
            ? ([['On', esc(pagesText(node.pages))]] as [string, string][])
            : []),
        ]),
        `<p>HTML:</p><pre><code>${esc(node.html)}</code></pre>`,
      ];
      if (node.summary) {
        parts.push(`<p>What to fix or check:</p><pre>${esc(node.summary)}</pre>`);
      }
      if (node.screenshot) {
        const href = fileHref(node.screenshot);
        parts.push(
          `<figure><img src="${href}" alt="Screenshot of element ${n} of issue ${String(issue.id)}, outlined in red." loading="lazy"><figcaption><a href="${href}">Open the screenshot of element ${n}</a></figcaption></figure>`,
        );
      }
      return `<li>${parts.join('\n')}</li>`;
    })
    .join('\n');
  const foundIn = foundInText(issue, results);
  return `<section aria-labelledby="issue-${String(issue.id)}">
<h${String(level)} id="issue-${String(issue.id)}">Issue ${String(issue.id)}: ${esc(issue.help)}</h${String(level)}>
${facts([
  ['Outcome', `<span class="status-${issue.outcome}">${esc(outcomeLabel(issue.outcome))}</span>`],
  ['Impact', esc(impactLabel(issue.impact))],
  ...(issue.pages
    ? ([
        [
          'Pages',
          `${esc(issue.pages.length)} (${issue.pages.map((n) => `<a href="#page-${String(n)}">page ${String(n)}</a>`).join(', ')})`,
        ],
      ] as [string, string][])
    : []),
  ...(issue.baseline
    ? ([['Compared with the baseline', esc(baselineText(issue.baseline))]] as [string, string][])
    : []),
  ...(foundIn ? ([['Found in', esc(foundIn)]] as [string, string][]) : []),
  ...(issue.component
    ? ([['Part of', esc(componentLabel(issue.component))]] as [string, string][])
    : []),
  ['Success criteria', criteria],
  ['Rule', link(`${issue.engine} ${issue.ruleId}`, issue.helpUrl)],
  ...(issue.alsoFoundBy && issue.alsoFoundBy.length > 0
    ? ([
        [
          'Also found by',
          issue.alsoFoundBy.map((a) => link(`${a.engine} ${a.ruleId}`, a.helpUrl)).join(', '),
        ],
      ] as [string, string][])
    : []),
  ['What it checks', esc(issue.description)],
  ['Elements', esc(issue.nodes.length)],
])}
<ol class="elements">
${elements}
</ol>
</section>`;
}

function pageRow(page: PageResult): string[] {
  const notAudited = pageNotAuditedText(page);
  const total = notAudited
    ? esc(notAudited.charAt(0).toUpperCase() + notAudited.slice(1))
    : `${esc(plural(page.failures, 'failure'))}, ${esc(page.needsReview)} needing review`;
  const byState = page.states
    .map((r) => `<li>${esc(stateLabel(r.state))}: ${esc(stateResultText(r))}</li>`)
    .join('');
  const shots = page.states.flatMap((r) => [
    ...(r.screenshot
      ? [
          {
            file: r.screenshot,
            text: `${stateLabel(r.state)} screenshot of page ${String(page.number)}`,
          },
        ]
      : []),
    ...(r.covered?.screenshot
      ? [
          {
            file: r.covered.screenshot,
            text: `${stateLabel(r.state)} screenshot of the pop-up on page ${String(page.number)}`,
          },
        ]
      : []),
    ...(r.focusOrder?.screenshot
      ? [
          {
            file: r.focusOrder.screenshot,
            text: `Focus order of page ${String(page.number)}, numbered`,
          },
        ]
      : []),
  ]);
  return [
    esc(page.number),
    link(page.url, page.url),
    esc(page.title ?? ''),
    esc(reasonsText(page)),
    page.states.length > 1 ? `<p>${total}</p><ul>${byState}</ul>` : total,
    shots.length === 0
      ? 'None'
      : `<ul>${shots
          .map((shot) => `<li><a href="${fileHref(shot.file)}">${esc(shot.text)}</a></li>`)
          .join('')}</ul>`,
  ];
}

function standardsHtml(results: ScanResults): string {
  if (results.standards.length === 0) return '';
  const parts = results.standards.map((s) => {
    const id = `standard-${s.id.replace(/[^a-z0-9-]/gi, '-')}`;
    const found = s.criteria.filter((c) => c.status === 'fail' || c.status === 'needs-review');
    const criteria =
      found.length === 0
        ? ''
        : `<h4>Criteria with failures or needing review</h4>
<ul>
${found
  .map((c) => {
    const ids = results.issues
      .filter((i) => !i.bestPractice && i.criteria.includes(c.id))
      .map((i) => i.id);
    return `<li>${esc(standardCriterionLabel(c))}: <span class="status-${esc(c.status)}">${esc(STATUS_LABELS[c.status])}</span>.${ids.length > 0 ? ` See ${issueRefs(ids)}.` : ''}</li>`;
  })
  .join('\n')}
</ul>`;
    const requirements =
      s.requirements.length === 0
        ? ''
        : `<h4>Requirements outside WCAG, to check by hand (${esc(s.requirements.length)})</h4>
<ul>
${s.requirements
  .map((r) => {
    const found = requirementFinding(r, results);
    return `<li>${esc(requirementText(r))}${found ? ` Scanner: ${esc(found)}` : ''}</li>`;
  })
  .join('\n')}
</ul>`;
    return `<section aria-labelledby="${id}">
<h3 id="${id}">${esc(s.name)}</h3>
${facts([
  ['Kind', esc(standardKindText(s))],
  ['WCAG', esc(standardWcagText(s, results))],
  ['About WCAG here', esc(s.wcag.note)],
  ['Who and what it applies to', esc(s.scope)],
  ...s.dates.map((d): [string, string] => [d.date, esc(d.event)]),
  ['Automated results for its criteria', esc(standardCountsText(s))],
  ['Last checked against its sources', esc(s.lastReviewed)],
])}
${criteria}
${requirements}
<h4>Sources</h4>
<ul>
${s.sources.map((src) => `<li>${link(src.title, src.url)}</li>`).join('\n')}
</ul>
</section>`;
  });
  const st = results.statement;
  const statement = st.required
    ? `<section aria-labelledby="statement">
<h3 id="statement">Accessibility statement</h3>
<p>${esc(STATEMENT_INTRO)}</p>
${facts(statementFacts(results).map(([label, text]): [string, string] => [label, esc(text)]))}
${st.notes.length > 0 ? `<ul>\n${st.notes.map((n) => `<li>${esc(n)}</li>`).join('\n')}\n</ul>` : ''}
</section>`
    : '';
  return `<section aria-labelledby="standards">
<h2 id="standards">Standards and laws</h2>
<p>${esc(STANDARDS_INTRO)}</p>
${statement}
${parts.join('\n')}
</section>`;
}

export function renderHtml(results: ScanResults): string {
  const s = results.summary;
  const site = siteLabel(results);
  const title = `Accessibility scan report: ${site}`;

  const summary = facts([
    ['Scope', esc(scopeLabel(results))],
    ['Pages scanned', `${esc(s.pagesScanned)} of ${esc(s.pagesRequested)}`],
    ...(s.pagesFailed > 0
      ? ([['Pages that could not be scanned', esc(s.pagesFailed)]] as [string, string][])
      : []),
    ...(s.pagesBlocked > 0
      ? ([['Pages blocked by the site', esc(`${String(s.pagesBlocked)}. ${BLOCKED_ADVICE}`)]] as [
          string,
          string,
        ][])
      : []),
    ...(s.pagesGated > 0
      ? ([['Pages behind a gate', esc(`${String(s.pagesGated)}. ${GATED_ADVICE}`)]] as [
          string,
          string,
        ][])
      : []),
    ...(s.pagesCovered > 0
      ? ([['Pages covered by a pop-up', esc(`${String(s.pagesCovered)}. ${COVERED_ADVICE}`)]] as [
          string,
          string,
        ][])
      : []),
    ['States', esc(statesText(results.settings.states.map((st) => st.name)))],
    ...(s.statesFailed > 0
      ? ([['States that could not be scanned on otherwise scanned pages', esc(s.statesFailed)]] as [
          string,
          string,
        ][])
      : []),
    [
      'Failures',
      esc(`${plural(s.failures.total, 'issue')} on ${plural(s.failures.elements, 'element')}`),
    ],
    [
      'Needing review',
      esc(
        `${plural(s.needsReview.total, 'issue')} on ${plural(s.needsReview.elements, 'element')}`,
      ),
    ],
    ...(results.issues.some((i) => i.pages)
      ? ([
          [
            'Site-wide issues (on more than one page)',
            esc(results.issues.filter((i) => i.pages).length),
          ],
        ] as [string, string][])
      : []),
    ...(results.settings.bestPractices
      ? ([
          ['Best practices (not WCAG requirements)', esc(plural(s.bestPractices.total, 'issue'))],
        ] as [string, string][])
      : []),
    ['Scanned', esc(utc(results.startedAt))],
  ]);

  const impactTable = table(
    'impact-caption',
    'Failures by impact',
    ['Impact', 'Issues'],
    (
      [
        ['Critical', s.failures.critical],
        ['Serious', s.failures.serious],
        ['Moderate', s.failures.moderate],
        ['Minor', s.failures.minor],
        ...(s.failures.unknown > 0
          ? ([['Unknown', s.failures.unknown]] as [string, number][])
          : []),
      ] as [string, number][]
    ).map(([label, n]) => [esc(label), esc(n)]),
  );

  const statusTable = table(
    'status-caption',
    'Success criteria by result',
    ['Result', 'Criteria'],
    [
      [STATUS_LABELS.fail, s.criteria.fail],
      [STATUS_LABELS['needs-review'], s.criteria['needs-review']],
      [STATUS_LABELS['no-failures-found'], s.criteria['no-failures-found']],
      [STATUS_LABELS['not-tested'], s.criteria['not-tested'] + s.criteria['satisfied-by-errata']],
    ].map(([label, n]) => [esc(label ?? ''), esc(n ?? 0)]),
  );

  const criteriaTable = table(
    'criteria-caption',
    `Every success criterion of ${scopeLabel(results)}`,
    ['Success criterion', 'Level', 'Result', 'Issues'],
    results.criteria.map((c) => criterionRow(c, results)),
  );

  const siteWide = results.issues.filter((i) => i.pages);
  const byPage = results.pages
    .map((page) => {
      const issues = results.issues.filter((i) => !i.pages && i.page === page.number);
      const shared = siteWide.filter((i) => i.pages?.includes(page.number));
      if (issues.length === 0 && shared.length === 0) return '';
      const heading = page.title !== undefined && page.title !== '' ? page.title : page.url;
      return `<section aria-labelledby="page-${String(page.number)}">
<h3 id="page-${String(page.number)}">Page ${String(page.number)}: ${esc(heading)}</h3>
<p>Address: ${link(page.url, page.url)}</p>
${shared.length > 0 ? `<p>Site-wide issues also on this page: ${issueRefs(shared.map((i) => i.id))}.</p>` : ''}
${issues.map((i) => issueHtml(i, results)).join('\n')}
</section>`;
    })
    .join('\n');
  const siteWideSection =
    siteWide.length === 0
      ? ''
      : `<section aria-labelledby="site-wide">
<h2 id="site-wide">Site-wide issues</h2>
<p>${esc(SITE_WIDE_INTRO)}</p>
${siteWide.map((i) => issueHtml(i, results, 3)).join('\n')}
</section>`;
  const cmp = results.comparison;
  const comparisonSection = !cmp
    ? ''
    : `<section aria-labelledby="comparison">
<h2 id="comparison">Compared with the baseline scan</h2>
${facts(comparisonFacts(cmp).map(([label, text]) => [label, esc(text)] as [string, string]))}
${
  cmp.fixed.length === 0
    ? ''
    : `<h3 id="fixed">Fixed issues</h3>
<p>Issues of the baseline scan not reported any more on the pages both scans covered.</p>
<ul>${cmp.fixed.map((f) => `<li>${link(fixedText(f), f.helpUrl)}</li>`).join('')}</ul>`
}
</section>`;

  const pagesTable = table(
    'pages-caption',
    'Pages in the sample',
    ['Page', 'Address', 'Title', 'Why it was chosen', 'Result', 'Screenshot'],
    results.pages.map(pageRow),
  );

  const d = results.discovery;
  const found = facts(
    discoveryFacts(results).map((f) => [
      f.label,
      f.urls
        ? `<ul>${f.urls.map((u) => `<li>${link(u, u)}</li>`).join('')}</ul>`
        : esc(f.text ?? ''),
    ]),
  );
  const templates =
    d.templates.length === 0
      ? ''
      : `<h3 id="templates">Templates found</h3>
<p>Pages were grouped into probable templates by address and page structure, so the sample includes one page of each.</p>
<ul>${d.templates.map((t) => `<li>${esc(templateText(t))}</li>`).join('')}</ul>`;
  const skippedList =
    d.skippedTotal === 0
      ? ''
      : `<h3 id="skipped">Pages left out</h3>
<p>${esc(
          d.skippedTotal > d.skipped.length
            ? `${plural(d.skippedTotal, 'page')} left out; the first ${String(d.skipped.length)} are listed. scan.log lists all of them.`
            : `${plural(d.skippedTotal, 'page')} left out.`,
        )}</p>
<ul>${d.skipped.map((s) => `<li>${link(s.url, s.url)}: ${esc(s.reason)}</li>`).join('')}</ul>`;

  const environment = facts([
    ['Tool', esc(`Acessivo Scanner ${results.tool.version}`)],
    ...results.engines.map(
      (e) =>
        ['Rule engine', esc(`${e.name} ${e.version}, ${plural(e.rulesRun, 'rule')} run`)] as [
          string,
          string,
        ],
    ),
    ['Browser', esc(browserText(results))],
    ...environmentFacts(results).map(([label, text]) => [label, esc(text)] as [string, string]),
    ...consentFacts(results).map(([label, text]) => [label, esc(text)] as [string, string]),
    ...results.consent
      .filter((c) => c.screenshot)
      .map(
        (c) =>
          [
            `Cookie banner screenshot, ${stateLabel(c.state).toLowerCase()}`,
            `<a href="${fileHref(c.screenshot ?? '')}">Screenshot of the page with the cookie banner showing</a>`,
          ] as [string, string],
      ),
    ['User agent', `<code>${esc(results.browser.userAgent)}</code>`],
    ...results.settings.states.map(
      (state) =>
        [
          `State: ${stateLabel(state.name)}`,
          esc(stateSetup(state)) +
            (state.userAgent === results.browser.userAgent
              ? ''
              : `; user agent <code>${esc(state.userAgent)}</code>`),
        ] as [string, string],
    ),
    ['Started', esc(utc(results.startedAt))],
    ['Finished', esc(utc(results.finishedAt))],
  ]);

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="${esc(footerText(results))}">
<title>${esc(title)}</title>
<style>${CSS}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<div class="wrap">
<main id="main">
<h1>${esc(title)}</h1>
<div class="notice"><p><strong>Important:</strong> ${esc(results.disclaimer)}</p></div>
<nav class="toc" aria-label="Contents">
<h2 id="contents">Contents</h2>
<ul>
<li><a href="#summary">Summary</a></li>
${cmp ? '<li><a href="#comparison">Compared with the baseline scan</a></li>\n' : ''}${results.standards.length > 0 ? '<li><a href="#standards">Standards and laws</a></li>\n' : ''}<li><a href="#criteria">Success criteria</a></li>
${siteWide.length > 0 ? '<li><a href="#site-wide">Site-wide issues</a></li>\n' : ''}<li><a href="#issues">Issues by page</a></li>
<li><a href="#pages">Pages in the sample and why</a></li>
<li><a href="#method">Method and environment</a></li>
</ul>
</nav>
<section aria-labelledby="summary">
<h2 id="summary">Summary</h2>
${summary}
${impactTable}
${statusTable}
</section>
${comparisonSection}
${standardsHtml(results)}
<section aria-labelledby="criteria">
<h2 id="criteria">Success criteria</h2>
<p>Every success criterion in scope, with what automation found. "No failures found by automation" is not a pass: the rules cover only part of each criterion, and every criterion needs manual testing.</p>
${criteriaTable}
</section>
${siteWideSection}
<section aria-labelledby="issues">
<h2 id="issues">Issues by page</h2>
${results.issues.length === 0 ? '<p>No issues found by automation.</p>' : byPage}
</section>
<section aria-labelledby="pages">
<h2 id="pages">Pages in the sample and why</h2>
${found}
${pagesTable}
${templates}
${skippedList}
</section>
<section aria-labelledby="method">
<h2 id="method">Method and environment</h2>
${environment}
</section>
</main>
<footer>
<p>${esc(footerText(results))}. ${link('Source code', results.tool.repository)}. ${link('Acessivo', results.tool.homepage)}.</p>
</footer>
</div>
</body>
</html>
`;
}
