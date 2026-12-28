import { criterion } from '../data/wcag.js';
import type { Issue, ScanResults } from '../model/types.js';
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
  STATE_LABELS,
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

/**
 * Escapes text so Markdown shows it as written, on one line. The text is
 * always placed after other text on its line, so characters that only
 * matter at the start of a line (#, -, 1.) need no escaping.
 */
export function mdText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/([\\`*_[\]<>|~&])/g, '\\$1');
}

function longestRun(text: string, char: string): number {
  let longest = 0;
  let run = 0;
  for (const c of text) {
    run = c === char ? run + 1 : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}

/** Inline code that cannot be closed early by backticks in the text. */
export function mdCode(text: string): string {
  const oneLine = text.replace(/\s+/g, ' ').trim();
  const fence = '`'.repeat(longestRun(oneLine, '`') + 1);
  return `${fence} ${oneLine} ${fence}`;
}

/** A fenced code block that cannot be closed early by the text. */
export function mdCodeBlock(text: string, lang = ''): string {
  const fence = '`'.repeat(Math.max(3, longestRun(text, '`') + 1));
  return `${fence}${lang}\n${text.replace(/\r\n?/g, '\n')}\n${fence}`;
}

/** A link, only for http and https URLs; anything else is shown as text. */
export function mdLink(text: string, url: string): string {
  if (!/^https?:\/\//i.test(url)) return mdText(text);
  const safe = url.replace(/[<>\s]/g, (c) => encodeURIComponent(c));
  return `[${mdText(text)}](<${safe}>)`;
}

/** A link to a file in the output folder. */
function mdFile(text: string, path: string): string {
  return `[${mdText(text)}](<${path.replace(/[<>\s]/g, (c) => encodeURIComponent(c))}>)`;
}

function issueTitle(issue: Issue): string {
  return `Issue ${String(issue.id)}: ${mdText(issue.help)}`;
}

function issueDetails(issue: Issue, results: ScanResults, level = 4): string[] {
  const lines: string[] = [];
  lines.push(`${'#'.repeat(level)} ${issueTitle(issue)}`, '');
  lines.push(`- Outcome: ${outcomeLabel(issue.outcome)}`);
  lines.push(`- Impact: ${impactLabel(issue.impact)}`);
  if (issue.pages) {
    lines.push(`- Pages: ${String(issue.pages.length)} (${pagesText(issue.pages)})`);
  }
  if (issue.baseline) lines.push(`- Compared with the baseline: ${baselineText(issue.baseline)}`);
  const foundIn = foundInText(issue, results);
  if (foundIn) lines.push(`- Found in: ${foundIn}`);
  if (issue.component) lines.push(`- Part of: ${componentLabel(issue.component)}`);
  if (issue.criteria.length > 0) {
    lines.push(
      `- Success criteria: ${issue.criteria
        .map((id) => {
          const c = criterion(id);
          return c ? mdLink(criterionLabel(id, results), c.understanding) : mdText(id);
        })
        .join('; ')}`,
    );
  } else {
    lines.push('- Success criteria: none (best practice)');
  }
  lines.push(`- Rule: ${mdLink(`${issue.engine} ${issue.ruleId}`, issue.helpUrl)}`);
  if (issue.alsoFoundBy && issue.alsoFoundBy.length > 0) {
    lines.push(
      `- Also found by: ${issue.alsoFoundBy.map((a) => mdLink(`${a.engine} ${a.ruleId}`, a.helpUrl)).join(', ')}`,
    );
  }
  lines.push(`- What it checks: ${mdText(issue.description)}`);
  lines.push(`- Elements: ${String(issue.nodes.length)}`, '');
  issue.nodes.forEach((node, index) => {
    lines.push(`Element ${String(index + 1)} of ${String(issue.nodes.length)}:`, '');
    lines.push(`- Selector: ${mdCode(node.selector)}`);
    if (node.xpath) lines.push(`- XPath: ${mdCode(node.xpath)}`);
    if (node.states.length < issue.states.length) {
      lines.push(`- Found in: ${statesText(node.states)} only`);
    }
    if (node.pages && issue.pages && node.pages.length < issue.pages.length) {
      lines.push(`- On: ${pagesText(node.pages)}`);
    }
    if (node.screenshot) lines.push(`- Screenshot: ${mdFile(node.screenshot, node.screenshot)}`);
    lines.push('', 'HTML:', '', mdCodeBlock(node.html, 'html'), '');
    if (node.summary)
      lines.push('What to fix or check:', '', mdCodeBlock(node.summary, 'text'), '');
  });
  return lines;
}

function standardsSection(results: ScanResults): string[] {
  const out = ['## Standards and laws', '', STANDARDS_INTRO, ''];
  if (results.statement.required) {
    out.push('### Accessibility statement', '', STATEMENT_INTRO, '');
    for (const [label, text] of statementFacts(results)) out.push(`- ${label}: ${mdText(text)}`);
    out.push('');
    for (const n of results.statement.notes) out.push(`- ${mdText(n)}`);
    if (results.statement.notes.length > 0) out.push('');
  }
  for (const s of results.standards) {
    out.push(`### ${mdText(s.name)}`, '');
    out.push(`- Kind: ${standardKindText(s)}`);
    out.push(`- WCAG: ${mdText(standardWcagText(s, results))}`);
    out.push(`- About WCAG here: ${mdText(s.wcag.note)}`);
    out.push(`- Who and what it applies to: ${mdText(s.scope)}`);
    for (const d of s.dates) out.push(`- ${d.date}: ${mdText(d.event)}`);
    out.push(`- Automated results for its criteria: ${standardCountsText(s)}`);
    out.push(`- Last checked against its sources: ${s.lastReviewed}`);
    out.push('');
    const found = s.criteria.filter((c) => c.status === 'fail' || c.status === 'needs-review');
    if (found.length > 0) {
      out.push('Criteria with failures or needing review:', '');
      for (const c of found) {
        const refs = results.issues
          .filter((i) => !i.bestPractice && i.criteria.includes(c.id))
          .map((i) => `issue ${String(i.id)}`);
        out.push(
          `- ${mdText(standardCriterionLabel(c))}: ${STATUS_LABELS[c.status]}.${refs.length > 0 ? ` See ${refs.join(', ')}.` : ''}`,
        );
      }
      out.push('');
    }
    if (s.requirements.length > 0) {
      out.push(
        `Requirements outside WCAG, to check by hand (${String(s.requirements.length)}):`,
        '',
      );
      for (const r of s.requirements) {
        const found = requirementFinding(r, results);
        out.push(`- ${mdText(requirementText(r))}${found ? ` Scanner: ${mdText(found)}` : ''}`);
      }
      out.push('');
    }
    out.push(`Sources: ${s.sources.map((src) => mdLink(src.title, src.url)).join('; ')}.`, '');
  }
  return out;
}

export function renderMarkdown(results: ScanResults): string {
  const { summary } = results;
  const out: string[] = [];
  out.push(`# Accessibility scan report: ${mdText(siteLabel(results))}`, '');
  out.push(`Important: ${results.disclaimer}`, '');
  out.push(`Scanned against ${scopeLabel(results)} on ${utc(results.startedAt)}.`, '');

  out.push('## Summary', '');
  out.push(`- Pages scanned: ${String(summary.pagesScanned)} of ${String(summary.pagesRequested)}`);
  if (summary.pagesFailed > 0) {
    out.push(`- Pages that could not be scanned: ${String(summary.pagesFailed)}`);
  }
  if (summary.pagesBlocked > 0) {
    out.push(`- Pages blocked by the site: ${String(summary.pagesBlocked)}. ${BLOCKED_ADVICE}`);
  }
  if (summary.pagesGated > 0) {
    out.push(`- Pages behind a gate: ${String(summary.pagesGated)}. ${GATED_ADVICE}`);
  }
  if (summary.pagesCovered > 0) {
    out.push(`- Pages covered by a pop-up: ${String(summary.pagesCovered)}. ${COVERED_ADVICE}`);
  }
  out.push(`- States: ${statesText(results.settings.states.map((s) => s.name))}`);
  if (summary.statesFailed > 0) {
    out.push(
      `- States that could not be scanned on otherwise scanned pages: ${String(summary.statesFailed)}`,
    );
  }
  out.push(
    `- Failures: ${plural(summary.failures.total, 'issue')} on ${plural(summary.failures.elements, 'element')} (critical ${String(summary.failures.critical)}, serious ${String(summary.failures.serious)}, moderate ${String(summary.failures.moderate)}, minor ${String(summary.failures.minor)})`,
  );
  out.push(
    `- Needing review: ${plural(summary.needsReview.total, 'issue')} on ${plural(summary.needsReview.elements, 'element')}`,
  );
  const siteWide = results.issues.filter((i) => i.pages);
  if (siteWide.length > 0) {
    out.push(`- Site-wide issues (on more than one page): ${String(siteWide.length)}`);
  }
  if (results.settings.bestPractices) {
    out.push(
      `- Best practices (not WCAG requirements): ${plural(summary.bestPractices.total, 'issue')}`,
    );
  }
  out.push(
    `- Success criteria in scope: ${String(results.criteria.length)}. With failures: ${String(summary.criteria.fail)}. Needing review: ${String(summary.criteria['needs-review'])}. No failures found by automation: ${String(summary.criteria['no-failures-found'])}. Not tested by automation: ${String(summary.criteria['not-tested'] + summary.criteria['satisfied-by-errata'])}.`,
  );
  out.push('');

  const cmp = results.comparison;
  if (cmp) {
    out.push('## Compared with the baseline scan', '');
    for (const [label, text] of comparisonFacts(cmp)) out.push(`- ${label}: ${mdText(text)}`);
    out.push('');
    if (cmp.fixed.length > 0) {
      out.push('### Fixed issues', '');
      out.push(
        'Issues of the baseline scan not reported any more on the pages both scans covered.',
        '',
      );
      for (const f of cmp.fixed) out.push(`- ${mdLink(fixedText(f), f.helpUrl)}`);
      out.push('');
    }
  }

  if (results.standards.length > 0) out.push(...standardsSection(results));

  out.push('## Success criteria', '');
  out.push(
    'Every success criterion in scope, with what automation found. "No failures found by automation" is not a pass: the rules cover only part of each criterion.',
    '',
  );
  for (const c of results.criteria) {
    const issues = results.issues.filter((i) => !i.bestPractice && i.criteria.includes(c.id));
    const refs =
      issues.length > 0 ? ` See ${issues.map((i) => `issue ${String(i.id)}`).join(', ')}.` : '';
    out.push(
      `- ${mdLink(criterionLabel(c.id, results), c.understanding)}: ${STATUS_LABELS[c.status]}.${refs}`,
    );
  }
  out.push('');

  if (siteWide.length > 0) {
    out.push('## Site-wide issues', '', SITE_WIDE_INTRO, '');
    for (const issue of siteWide) out.push(...issueDetails(issue, results, 3));
  }

  out.push('## Issues by page', '');
  if (results.issues.length === 0) out.push('No issues found by automation.', '');
  for (const page of results.pages) {
    const issues = results.issues.filter((i) => !i.pages && i.page === page.number);
    const shared = siteWide.filter((i) => i.pages?.includes(page.number));
    if (issues.length === 0 && shared.length === 0) continue;
    out.push(
      `### Page ${String(page.number)}: ${mdText(page.title === undefined || page.title === '' ? page.url : page.title)}`,
      '',
    );
    out.push(`Address: ${mdLink(page.url, page.url)}`, '');
    if (shared.length > 0) {
      out.push(
        `Site-wide issues also on this page: ${shared.map((i) => `issue ${String(i.id)}`).join(', ')}.`,
        '',
      );
    }
    for (const issue of issues) out.push(...issueDetails(issue, results));
  }

  out.push('## Pages in the sample and why', '');
  for (const f of discoveryFacts(results)) {
    if (f.urls) {
      out.push(`- ${mdText(f.label)}:`);
      for (const u of f.urls) out.push(`  - ${mdLink(u, u)}`);
    } else {
      out.push(`- ${mdText(f.label)}: ${mdText(f.text ?? '')}`);
    }
  }
  out.push('');
  for (const page of results.pages) {
    const parts = [`${String(page.number)}. ${mdLink(page.url, page.url)}`];
    if (page.title) parts.push(`. Title: ${mdText(page.title)}`);
    parts.push(`. Why: ${mdText(reasonsText(page))}`);
    const notAudited = pageNotAuditedText(page);
    if (notAudited) {
      parts.push(`. Result: ${mdText(notAudited)}`);
    } else {
      parts.push(
        `. Result: ${plural(page.failures, 'failure')}, ${String(page.needsReview)} needing review`,
      );
    }
    out.push(parts.join(''));
    // A nested list is indented to the content of its numbered item.
    const indent = ' '.repeat(`${String(page.number)}. `.length);
    for (const r of page.states) {
      const label = STATE_LABELS[r.state];
      const shot =
        (r.screenshot ? `. ${mdFile(`${label} screenshot`, r.screenshot)}` : '') +
        (r.covered?.screenshot
          ? `. ${mdFile(`${label} pop-up screenshot`, r.covered.screenshot)}`
          : '') +
        (r.focusOrder?.screenshot
          ? `. ${mdFile('Focus order screenshot', r.focusOrder.screenshot)}`
          : '');
      out.push(`${indent}- ${label}: ${mdText(stateResultText(r))}${shot}`);
    }
  }
  out.push('');
  const d = results.discovery;
  if (d.templates.length > 0) {
    out.push('### Templates found', '');
    out.push(
      'Pages were grouped into probable templates by address and page structure, so the sample includes one page of each.',
      '',
    );
    for (const t of d.templates) out.push(`- ${mdText(templateText(t))}`);
    out.push('');
  }
  if (d.skippedTotal > 0) {
    out.push('### Pages left out', '');
    out.push(
      d.skippedTotal > d.skipped.length
        ? `${plural(d.skippedTotal, 'page')} left out; the first ${String(d.skipped.length)} are listed. scan.log lists all of them.`
        : `${plural(d.skippedTotal, 'page')} left out.`,
      '',
    );
    for (const s of d.skipped) out.push(`- ${mdLink(s.url, s.url)}: ${mdText(s.reason)}`);
    out.push('');
  }

  out.push('## Method and environment', '');
  out.push(`- Tool: Acessivo Scanner ${results.tool.version}`);
  for (const e of results.engines) {
    out.push(`- Engine: ${e.name} ${e.version}, ${plural(e.rulesRun, 'rule')} run`);
  }
  out.push(`- Browser: ${mdText(browserText(results))}`);
  for (const [label, text] of environmentFacts(results)) out.push(`- ${label}: ${mdText(text)}`);
  for (const [label, text] of consentFacts(results)) out.push(`- ${label}: ${mdText(text)}`);
  for (const c of results.consent.filter((r) => r.screenshot)) {
    out.push(
      `- Screenshot of the cookie banner, ${STATE_LABELS[c.state].toLowerCase()}: ${mdFile(c.screenshot ?? '', c.screenshot ?? '')}`,
    );
  }
  out.push(`- User agent: ${mdCode(results.browser.userAgent)}`);
  for (const state of results.settings.states) {
    const ua =
      state.userAgent === results.browser.userAgent
        ? ''
        : `; user agent ${mdCode(state.userAgent)}`;
    out.push(`- State ${STATE_LABELS[state.name]}: ${mdText(stateSetup(state))}${ua}`);
  }
  out.push(`- Scope: ${scopeLabel(results)}`);
  out.push(`- Started: ${utc(results.startedAt)}`);
  out.push(`- Finished: ${utc(results.finishedAt)}`);
  out.push('');
  out.push('---', '');
  out.push(
    `${footerText(results)}. ${mdLink('Source code', results.tool.repository)}. ${mdLink('Acessivo', results.tool.homepage)}.`,
  );
  return `${out.join('\n')}\n`;
}
