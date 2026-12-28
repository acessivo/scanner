// Draft templates for after the manual audit (SCANNER.md section 8): a manual
// audit report skeleton with the automated findings filled in, and, for the
// public sector profiles, a draft accessibility statement in the GOV.UK or
// EU model structure. Both are clearly titled as drafts.

import { criterion, criterionName } from '../data/wcag.js';
import type { Issue, ScanResults } from '../model/types.js';
import { mdLink, mdText } from './markdown.js';
import {
  impactLabel,
  outcomeLabel,
  pagesText,
  plural,
  scopeLabel,
  siteLabel,
  STATUS_LABELS,
  utc,
} from './text.js';

const TO_COMPLETE = '[To complete after the manual audit.]';

const day = (iso: string): string => iso.slice(0, 10);

function issuePages(issue: Issue): string {
  return issue.pages ? pagesText(issue.pages) : `page ${String(issue.page)}`;
}

/** "1.1.1 Non-text Content" in the WCAG version scanned. */
function criterionText(id: string, results: ScanResults): string {
  const c = criterion(id);
  return c ? `${id} ${criterionName(c, results.settings.wcagVersion)}` : id;
}

/** The failures automation found, with their criteria, for the "known issues" lists. */
function failures(results: ScanResults): Issue[] {
  return results.issues.filter((i) => !i.bestPractice && i.outcome === 'fail');
}

export function reportTemplate(results: ScanResults): string {
  const out: string[] = [];
  const site = siteLabel(results);
  const scanned = results.pages.filter((p) => p.status === 'scanned');
  out.push(`# Draft accessibility audit report: ${mdText(site)}`, '');
  out.push(
    `Draft: this report is a skeleton written by Acessivo Scanner ${results.tool.version} from an automated scan. Only the automated findings are filled in; every success criterion is "to be tested" until the manual audit is done. Remove this paragraph when the report is complete.`,
    '',
  );
  out.push('## 1. About this audit', '');
  out.push(`- Website: ${mdText(site)}`);
  out.push(`- Audited against: ${scopeLabel(results)}`);
  out.push(`- Automated scan: ${utc(results.startedAt)}`);
  out.push(`- Manual testing dates: ${TO_COMPLETE}`);
  out.push(`- Auditor: ${TO_COMPLETE}`);
  out.push(
    '- Method: W3C Website Accessibility Conformance Evaluation Methodology (WCAG-EM): scope, explore, sample, evaluate, report.',
  );
  out.push(`- Browsers and assistive technologies used: ${TO_COMPLETE}`);
  out.push('');
  out.push('### Pages in the sample', '');
  for (const p of results.pages) {
    const title = p.title === undefined || p.title === '' ? '' : ` (${mdText(p.title)})`;
    out.push(
      `${String(p.number)}. ${mdLink(p.url, p.url)}${title}: ${mdText(p.reasons.join('; '))}${p.status === 'scanned' ? '' : `; not scanned (${p.status})`}`,
    );
  }
  out.push('', `Pages and processes added by the auditor: ${TO_COMPLETE}`, '');

  out.push('## 2. Summary', '');
  out.push(`${TO_COMPLETE} State the overall result and the most important problems.`, '');
  const s = results.summary;
  out.push('Automated findings, for reference:', '');
  out.push(`- Pages scanned: ${String(s.pagesScanned)} of ${String(s.pagesRequested)}`);
  out.push(
    `- Failures: ${plural(s.failures.total, 'issue')} on ${plural(s.failures.elements, 'element')} (critical ${String(s.failures.critical)}, serious ${String(s.failures.serious)}, moderate ${String(s.failures.moderate)}, minor ${String(s.failures.minor)})`,
  );
  out.push(`- Needing review: ${plural(s.needsReview.total, 'issue')}`);
  out.push(
    `- Success criteria in scope: ${String(results.criteria.length)}; with failures found by automation: ${String(s.criteria.fail)}`,
  );
  out.push('');

  out.push('## 3. Results by success criterion', '');
  out.push(
    'Replace "To be tested" with pass, fail or not applicable, and describe each failure: where it is, what goes wrong, and who it affects.',
    '',
  );
  for (const c of results.criteria) {
    const issues = results.issues.filter((i) => !i.bestPractice && i.criteria.includes(c.id));
    out.push(`### ${c.id} ${mdText(c.name)} (level ${c.level})`, '');
    out.push(
      `- Result: ${c.status === 'satisfied-by-errata' ? 'Satisfied: always satisfied for HTML under the W3C errata' : 'To be tested'}`,
    );
    out.push(`- Automated: ${STATUS_LABELS[c.status]}`);
    for (const i of issues) {
      out.push(
        `  - Issue ${String(i.id)}: ${mdText(i.help)} (${outcomeLabel(i.outcome).toLowerCase()}, impact ${impactLabel(i.impact)}, ${plural(i.nodes.length, 'element')}, ${issuePages(i)})`,
      );
    }
    out.push(`- Findings: ${TO_COMPLETE}`, '');
  }

  if (results.standards.some((st) => st.requirements.length > 0)) {
    out.push('## 4. Requirements outside WCAG', '');
    for (const st of results.standards) {
      if (st.requirements.length === 0) continue;
      out.push(`### ${mdText(st.shortName)}`, '');
      for (const r of st.requirements) {
        const id = /^[\dA-Z]/.test(r.id) ? `${r.id} ` : '';
        out.push(`- ${mdText(`${id}${r.title}`)}: To be tested`);
      }
      out.push('');
    }
  }

  out.push(
    `## ${results.standards.some((st) => st.requirements.length > 0) ? '5' : '4'}. Recommendations`,
    '',
  );
  out.push(`${TO_COMPLETE} List what to fix first, and how.`, '');
  out.push('---', '');
  out.push(
    `Automated findings from Acessivo Scanner ${results.tool.version}. ${scanned.length > 0 ? `The automated report (report.html) has the evidence for each issue. ` : ''}This report is not legal advice.`,
  );
  return `${out.join('\n')}\n`;
}

/** The known failures, in the words of the GOV.UK sample statement. */
function knownFailures(results: ScanResults): string[] {
  const list = failures(results);
  if (list.length === 0) {
    return [
      '- [No failures were found by automation. List the failures found in the manual audit.]',
    ];
  }
  return [
    ...list.map(
      (i) =>
        `- ${mdText(i.help)} (${issuePages(i)}). This fails WCAG ${results.settings.wcagVersion} success criteri${i.criteria.length === 1 ? 'on' : 'a'} ${i.criteria.map((c) => criterionText(c, results)).join(', ')}. [We plan to fix this by date.]`,
    ),
    '- [Add the failures found in the manual audit.]',
  ];
}

function ukStatement(results: ScanResults): string[] {
  const site = siteLabel(results);
  const version = results.settings.wcagVersion;
  const out: string[] = [];
  out.push(`# Accessibility statement for ${mdText(site)}`, '');
  out.push(
    `This accessibility statement applies to ${mdText(site)}. This website is run by [name of organisation]. We want as many people as possible to be able to use this website. [Describe what users can do, for example change colours, zoom in up to 400 percent without the text spilling off the screen, and navigate with a keyboard or a screen reader.]`,
    '',
  );
  out.push('## How accessible this website is', '');
  out.push('We know some parts of this website are not fully accessible:', '');
  out.push(...knownFailures(results).slice(0, 10), '');
  out.push('## Feedback and contact information', '');
  out.push(
    'If you find any problems not listed on this page or think we are not meeting accessibility requirements, or you need information on this website in a different format, contact: [email address, phone number and other ways]. We will consider your request and get back to you in [number] days.',
    '',
  );
  out.push('## Enforcement procedure', '');
  out.push(
    'The Equality and Human Rights Commission (EHRC) is responsible for enforcing the Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018 (the "accessibility regulations"). If you are not happy with how we respond to your complaint, contact the Equality Advisory and Support Service (EASS). [For Northern Ireland: refer users to the Equality Commission for Northern Ireland instead.]',
    '',
  );
  out.push("## Technical information about this website's accessibility", '');
  out.push(
    '[Name of organisation] is committed to making its website accessible, in accordance with the Public Sector Bodies (Websites and Mobile Applications) (No. 2) Accessibility Regulations 2018.',
    '',
  );
  out.push('### Compliance status', '');
  out.push(
    `This website is [fully / partially / not] compliant with the Web Content Accessibility Guidelines version ${version} AA standard, [due to the non-compliances listed below]. ${TO_COMPLETE} An automated scan cannot show compliance.`,
    '',
  );
  out.push('### Non-accessible content', '');
  out.push('The content listed below is non-accessible for the following reasons.', '');
  out.push('#### Non-compliance with the accessibility regulations', '');
  out.push(...knownFailures(results), '');
  out.push('#### Disproportionate burden', '');
  out.push(`${TO_COMPLETE} Only after a disproportionate burden assessment.`, '');
  out.push("#### Content that's not within the scope of the accessibility regulations", '');
  out.push(
    `${TO_COMPLETE} For example PDFs published before 23 September 2018, or live video.`,
    '',
  );
  out.push("## What we're doing to improve accessibility", '');
  out.push(TO_COMPLETE, '');
  out.push('## Preparation of this accessibility statement', '');
  out.push(
    `This statement was prepared on [date]. It was last reviewed on [date]. This website was last tested on [date]. The test was carried out by [name of organisation]. [Describe how pages were chosen.] An automated scan of ${plural(results.summary.pagesScanned, 'page')} was run on ${day(results.startedAt)} with Acessivo Scanner, choosing pages following WCAG-EM.`,
    '',
  );
  return out;
}

function euStatement(results: ScanResults): string[] {
  const site = siteLabel(results);
  const out: string[] = [];
  out.push('# Accessibility statement', '');
  out.push(
    `[Name of public sector body] is committed to making its website accessible, in accordance with [national legislation transposing Directive (EU) 2016/2102]. This accessibility statement applies to ${mdText(site)}.`,
    '',
  );
  out.push('## Compliance status', '');
  out.push(
    `This website is [fully / partially / not] compliant with [EN 301 549 V3.2.1 / the national law], [due to the non-compliances listed below]. ${TO_COMPLETE} An automated scan cannot show compliance.`,
    '',
  );
  out.push('## Non-accessible content', '');
  out.push('The content listed below is non-accessible for the following reasons:', '');
  out.push('### (a) Non-compliance with [the national legislation]', '');
  out.push(...knownFailures(results), '');
  out.push('### (b) Disproportionate burden', '');
  out.push(`${TO_COMPLETE} Only after a disproportionate burden assessment.`, '');
  out.push('### (c) The content is not within the scope of the applicable legislation', '');
  out.push(TO_COMPLETE, '');
  out.push('## Preparation of this accessibility statement', '');
  out.push(
    `This statement was prepared on [date]. The method used to prepare the statement is [a self-assessment / an assessment carried out by a third party]. [The statement was last reviewed on date.] An automated scan of ${plural(results.summary.pagesScanned, 'page')} was run on ${day(results.startedAt)} with Acessivo Scanner.`,
    '',
  );
  out.push('## Feedback and contact information', '');
  out.push(
    '[Describe the feedback mechanism and link to it, to report accessibility problems and to request content that is excluded or not accessible. Give the contact details of the person or unit responsible.]',
    '',
  );
  out.push('## Enforcement procedure', '');
  out.push(
    '[Describe the enforcement procedure to use when a response to a notification or request is not satisfactory, with a link to it and the contact details of the enforcement body.]',
    '',
  );
  return out;
}

/** The draft statement, or undefined when no public sector standard was chosen. */
export function statementDraft(results: ScanResults): string | undefined {
  const uk = results.standards.some((s) => s.id === 'uk-psbar');
  const eu = results.standards.some((s) => s.id === 'wad');
  if (!uk && !eu) return undefined;
  const out: string[] = [];
  out.push(
    `Draft: an accessibility statement written by Acessivo Scanner ${results.tool.version} from an automated scan, in the structure of ${[uk ? 'the GOV.UK sample statement' : '', eu ? 'the EU model statement (Implementing Decision (EU) 2018/1523)' : ''].filter(Boolean).join(' and ')}. Parts in square brackets are to complete after the manual audit; the known failures listed are only those automation found. Remove this paragraph before publishing. Not legal advice.`,
    '',
  );
  if (uk) out.push(...ukStatement(results));
  if (uk && eu) out.push('---', '');
  if (eu) out.push(...euStatement(results));
  return `${out.join('\n')}\n`;
}
