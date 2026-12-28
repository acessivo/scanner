// The manual audit guidelines (SCANNER.md section 8): a plan for checking by
// hand what automation cannot, for the scanned site. Browser-safe: returns
// the files' contents, like the other report writers.

import { manualCheck, manualData } from '../data/manual.js';
import type { ManualInventory } from '../data/manual.js';
import { criterion, wcagData } from '../data/wcag.js';
import type {
  CriterionResult,
  Issue,
  PageInventory,
  PageResult,
  ScanResults,
} from '../model/types.js';
import { csvCell } from './csv.js';
import { reportTemplate, statementDraft } from './templates.js';
import { mdCode, mdLink, mdText } from './markdown.js';
import { plural, requirementFinding, scopeLabel, siteLabel, STATUS_LABELS, utc } from './text.js';

/** One file of the guidelines, with its path inside the output folder. */
export interface ManualFile {
  path: string;
  content: string;
}

const RESULT_LINES = ['Result (pass, fail or not applicable):', '', 'Notes:', ''];

/** "01-home" style file names for the page files. */
export function pageSlug(page: PageResult): string {
  let path = page.url;
  try {
    path = new URL(page.url).pathname;
  } catch {
    // Keep the URL as it is.
  }
  // Words joined with hyphens; split and join rather than trimming hyphens
  // with a regular expression, which can be slow on long runs of them.
  const words = path
    .toLowerCase()
    .replace(/\.(html?|php|aspx?)$/, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  let slug = '';
  for (const w of words) {
    const next = slug === '' ? w : `${slug}-${w}`;
    if (next.length > 50) break;
    slug = next;
  }
  slug ||= words[0]?.slice(0, 50) ?? '';
  slug ||= 'home';
  return `${String(page.number).padStart(2, '0')}-${slug}`;
}

function pageFile(page: PageResult): string {
  return `manual/pages/${pageSlug(page)}.md`;
}

function inventoryOf(page: PageResult): PageInventory | undefined {
  return page.states.find((s) => s.inventory)?.inventory;
}

function wcagIssues(results: ScanResults, id: string): Issue[] {
  return results.issues.filter((i) => !i.bestPractice && i.criteria.includes(id));
}

function onPage(issue: Issue, page: number): boolean {
  return issue.pages ? issue.pages.includes(page) : issue.page === page;
}

/** What automation found for a criterion, in a sentence. */
function automatedText(c: CriterionResult, results: ScanResults): string {
  const issues = wcagIssues(results, c.id);
  const refs =
    issues.length > 0 ? ` (${issues.map((i) => `issue ${String(i.id)}`).join(', ')})` : '';
  return `${STATUS_LABELS[c.status]}${refs}.`;
}

/** The number of items of an inventory part on a page, or undefined when there is nothing. */
function countOn(kind: ManualInventory, page: PageResult, results: ScanResults): number {
  if (kind === 'focus-order') {
    return page.states.find((s) => s.focusOrder)?.focusOrder?.stops ?? 0;
  }
  if (kind === 'colour') {
    return results.issues.filter(
      (i) =>
        !i.bestPractice &&
        onPage(i, page.number) &&
        i.criteria.some((c) => c === '1.4.1' || c === '1.4.3' || c === '1.4.6' || c === '1.4.11'),
    ).length;
  }
  return inventoryOf(page)?.counts[kind] ?? 0;
}

/** "Images: page 1 (5), page 3 (2)", linking to the page files. */
function whereToLook(
  kinds: readonly ManualInventory[],
  results: ScanResults,
  fromRoot: boolean,
): string[] {
  const labels = manualData().inventory;
  const lines: string[] = [];
  for (const kind of kinds) {
    const found = results.pages
      .filter((p) => p.status === 'scanned')
      .map((p) => ({ p, n: countOn(kind, p, results) }))
      .filter(({ n }) => n > 0);
    if (found.length === 0) continue;
    const pages = found
      .map(({ p, n }) => {
        const file = fromRoot ? pageFile(p).slice('manual/'.length) : pageFile(p);
        return `[page ${String(p.number)}](<${file}>) (${String(n)})`;
      })
      .join(', ');
    lines.push(`${labels[kind]}: ${pages}`);
  }
  return lines;
}

function readme(results: ScanResults): string {
  const out: string[] = [];
  const scanned = results.pages.filter((p) => p.status === 'scanned');
  out.push(`# Manual audit guidelines: ${mdText(siteLabel(results))}`, '');
  out.push(
    `Important: these guidelines come from an automated scan against ${scopeLabel(results)} on ${utc(results.startedAt)}. Automation finds only some accessibility issues; every success criterion still needs checking by hand, including those where automation found no failures. Nothing here is legal advice.`,
    '',
  );
  out.push('## Files', '');
  out.push(
    '- `checklist.md`: every success criterion in scope, with what automation found, what to check, how, the pass and fail conditions, the pages to look at, and a result line to fill in.',
  );
  out.push(
    '- `checklist.csv`: the same checklist, one row per criterion and page, for a spreadsheet.',
  );
  out.push(
    '- `pages/`: one file per page in the sample, listing what the page contains (images, media, headings, landmarks, links, controls, form fields, widgets and more) with the criteria to check on each.',
  );
  if (results.standards.length > 0) {
    out.push(
      '- `standards.md`: the requirements outside WCAG of the standards and laws chosen, each with a result line.',
    );
  }
  out.push(
    '- `report-template.md`: a draft manual audit report with the automated findings filled in and every criterion "to be tested", to complete after the audit.',
  );
  if (results.standards.some((s) => s.id === 'uk-psbar' || s.id === 'wad')) {
    out.push(
      '- `statement-draft.md`: a draft accessibility statement in the GOV.UK or EU model structure, listing the failures automation found; every other part is to complete after the audit.',
    );
  }
  out.push('');
  out.push('## How to use them', '');
  out.push(
    'Follow the steps of the W3C Website Accessibility Conformance Evaluation Methodology (WCAG-EM):',
    '',
  );
  out.push(
    `1. Scope: agree what the audit covers: the website, its WCAG version and level (${scopeLabel(results)}), and the browsers and assistive technologies.`,
  );
  out.push(
    '2. Explore: find the key pages, functions and processes (for example sign-in, search, checkout or a contact form) and the technologies they rely on.',
  );
  out.push(
    `3. Sample: start from the ${plural(scanned.length, 'page')} the scanner chose (listed below, with why) and add complete processes and any page types it did not reach, such as pages behind sign-in.`,
  );
  out.push(
    '4. Evaluate: for each criterion in `checklist.md`, check the pages listed, using the page files for the elements to look at. Record pass, fail or not applicable, with notes on failures (page, element and what goes wrong).',
  );
  out.push(
    "5. Report: summarise the results; the scanner's report.html and report.md hold the automated findings to include.",
    '',
  );
  out.push('## Assistive technology and browsers', '');
  out.push('Test with at least these combinations:', '');
  out.push('- NVDA with Firefox and with Chrome, on Windows.');
  out.push('- JAWS with Chrome, on Windows.');
  out.push('- VoiceOver with Safari, on macOS and on iOS.');
  out.push('- TalkBack with Chrome, on Android.');
  out.push(
    '- Keyboard only, browser zoom to 200 and 400 percent, a window 320 CSS pixels wide, and the operating system settings for larger text, reduced motion and forced colours (high contrast).',
    '',
  );
  out.push('## Pages in the sample', '');
  for (const p of results.pages) {
    const label = p.title === undefined || p.title === '' ? p.url : p.title;
    if (p.status === 'scanned') {
      out.push(
        `- [Page ${String(p.number)}: ${mdText(label)}](<${pageFile(p).slice('manual/'.length)}>): ${mdText(p.reasons.join('; '))}`,
      );
    } else {
      out.push(
        `- Page ${String(p.number)}: ${mdText(label)}: not scanned (${p.status}); check it by hand.`,
      );
    }
  }
  out.push('');
  out.push('## What these guidelines do not cover', '');
  out.push(
    'Pages not in the sample, pages behind sign-in unless they were scanned, downloadable documents (listed in the page files for a separate audit), and the site\'s mobile apps. The "what to check" texts summarise the W3C Understanding documents, which remain the reference: follow the link of each criterion.',
    '',
  );
  return `${out.join('\n')}\n`;
}

function checklist(results: ScanResults): string {
  const data = wcagData();
  const methods = manualData().methods;
  const out: string[] = [];
  out.push(`# Manual audit checklist: ${mdText(siteLabel(results))}`, '');
  out.push(
    `Every success criterion of ${scopeLabel(results)}, grouped by principle and guideline. "No failures found by automation" is not a pass: check every criterion by hand.`,
    '',
  );
  const inScope = new Set(results.criteria.map((c) => c.id));
  for (const principle of data.principles) {
    const guidelines = data.guidelines.filter((g) => g.principle === principle.id);
    const criteria = results.criteria.filter((c) => c.id.startsWith(`${principle.id}.`));
    if (criteria.length === 0) continue;
    out.push(`## Principle ${principle.id}: ${principle.name}`, '');
    for (const g of guidelines) {
      const list = results.criteria.filter(
        (c) => inScope.has(c.id) && criterion(c.id)?.guideline === g.id,
      );
      if (list.length === 0) continue;
      out.push(`### Guideline ${g.id}: ${g.name}`, '');
      for (const c of list) {
        const info = criterion(c.id);
        const m = manualCheck(c.id);
        out.push(`#### ${c.id} ${mdText(c.name)} (level ${c.level})`, '');
        out.push(`- Automated: ${mdText(automatedText(c, results))}`);
        if (m) {
          out.push(`- What to check: ${mdText(m.check)}`);
          out.push(`- How: ${m.how.map((h) => methods[h]).join('; ')}`);
          out.push(`- Pass: ${mdText(m.pass)}`);
          out.push(`- Fail: ${mdText(m.fail)}`);
          const where = whereToLook(m.inventory, results, true);
          if (where.length > 0) {
            out.push('- Where to look:');
            for (const w of where) out.push(`  - ${w}`);
          }
        }
        out.push(
          `- Reference: ${mdLink('Understanding', c.understanding)}${info ? `, ${mdLink('How to meet', info.howToMeet)}` : ''}`,
        );
        if (c.note) out.push(`- Note: ${mdText(c.note)}`);
        out.push('', ...RESULT_LINES);
      }
    }
  }
  return `${out.join('\n')}\n`;
}

function checklistCsv(results: ScanResults): string {
  const rows: string[][] = [
    [
      'criterion',
      'name',
      'level',
      'page',
      'url',
      'check',
      'automated',
      'issues',
      'result',
      'notes',
    ],
  ];
  const scanned = results.pages.filter((p) => p.status === 'scanned');
  for (const c of results.criteria) {
    const m = manualCheck(c.id);
    for (const p of scanned) {
      const issues = wcagIssues(results, c.id).filter((i) => onPage(i, p.number));
      const status =
        c.status === 'satisfied-by-errata' || c.status === 'not-tested'
          ? STATUS_LABELS[c.status]
          : issues.some((i) => i.outcome === 'fail')
            ? STATUS_LABELS.fail
            : issues.length > 0
              ? STATUS_LABELS['needs-review']
              : c.status === 'no-failures-found'
                ? STATUS_LABELS['no-failures-found']
                : STATUS_LABELS['not-tested'];
      rows.push([
        c.id,
        c.name,
        c.level,
        String(p.number),
        p.url,
        m?.check ?? '',
        status,
        issues.map((i) => String(i.id)).join(' '),
        '',
        '',
      ]);
    }
  }
  return `${rows.map((r) => r.map((cell) => csvCell(cell)).join(',')).join('\r\n')}\r\n`;
}

/** Criteria among ids that are in scope, as "1.1.1, 1.4.5". */
function refs(ids: readonly string[], inScope: Set<string>): string {
  const list = ids.filter((id) => inScope.has(id));
  return list.length > 0 ? ` (${list.join(', ')})` : '';
}

function pageGuide(page: PageResult, results: ScanResults): string {
  const inScope = new Set(results.criteria.map((c) => c.id));
  const inv = inventoryOf(page);
  const out: string[] = [];
  const label = page.title === undefined || page.title === '' ? page.url : page.title;
  out.push(`# Page ${String(page.number)}: ${mdText(label)}`, '');
  out.push(`- Address: ${mdLink(page.url, page.url)}`);
  out.push(`- Why it is in the sample: ${mdText(page.reasons.join('; '))}`);
  out.push(
    `- Automated: ${plural(page.failures, 'failure')}, ${String(page.needsReview)} needing review. See report.html.`,
  );
  const shot = page.states.find((s) => s.screenshot)?.screenshot;
  if (shot) out.push(`- Screenshot: [${mdText(shot)}](<../../${shot}>)`);
  out.push('');
  out.push(
    'What the page contains, to check by hand. Names are worked out by the scanner in a simplified way; check them with a screen reader. Lists show at most the first 200 items.',
    '',
  );
  if (!inv) {
    out.push('The scanner could not list what this page contains; check it as a whole.', '');
    return `${out.join('\n')}\n`;
  }
  const more = (kind: keyof PageInventory['counts'], shown: number): string[] =>
    inv.counts[kind] > shown ? [`- And ${String(inv.counts[kind] - shown)} more.`] : [];
  const section = (title: string, ids: string[], intro: string, lines: string[]): void => {
    out.push(`## ${title}${refs(ids, inScope)}`, '', intro, '');
    out.push(...(lines.length > 0 ? lines : ['- None found.']), '');
  };

  section(
    'Images',
    ['1.1.1', '1.4.5', '1.4.9'],
    'Is each text alternative meaningful in context, empty only for decoration, and does it name the target for images in links and buttons? Are there images of text?',
    [
      ...inv.images.map((i) => {
        const alt =
          i.alt === null
            ? i.name
              ? `no alt attribute; name ${mdCode(i.name)}`
              : 'no alt attribute and no name'
            : i.decorative
              ? 'marked as decorative'
              : `alt ${mdCode(i.alt)}`;
        return `- ${mdCode(i.selector)}: ${alt}, ${String(i.width)} by ${String(i.height)}${i.inLink ? ', in a link or button' : ''}${i.src ? `, ${mdText(i.src)}` : ''}`;
      }),
      ...more('images', inv.images.length),
    ],
  );
  section(
    'Video and audio',
    ['1.2.1', '1.2.2', '1.2.3', '1.2.4', '1.2.5', '1.4.2', '2.2.2'],
    'Play each one: captions, audio description or a transcript as needed, controls that work with the keyboard and a screen reader, and no sound or motion that starts on its own without a way to stop it.',
    [
      ...inv.media.map(
        (m) =>
          `- ${mdCode(m.selector)}: ${m.kind}${m.name ? ` ${mdCode(m.name)}` : ''}; ${m.autoplay ? 'plays on its own' : 'does not play on its own'}; ${m.controls ? 'has controls' : 'no controls'}; tracks: ${m.tracks.length > 0 ? m.tracks.map((t) => `${t.kind}${t.lang ? ` (${t.lang})` : ''}`).join(', ') : 'none'}`,
      ),
      ...more('media', inv.media.length),
    ],
  );
  section(
    'Headings',
    ['1.3.1', '2.4.6', '2.4.10'],
    'Does the outline match the visual structure, with every heading describing its section and text that looks like a heading marked up as one?',
    [
      ...inv.headings.map(
        (h) =>
          `${'  '.repeat(Math.max(0, Math.min(h.level, 6) - 1))}- Level ${String(h.level)}: ${h.text ? mdText(h.text) : '(empty)'}`,
      ),
      ...more('headings', inv.headings.length),
    ],
  );
  section(
    'Landmarks',
    ['1.3.1', '2.4.1'],
    'Is all content inside a landmark, is there one main landmark, and are landmarks of the same kind told apart by their names?',
    [
      ...inv.landmarks.map(
        (l) => `- ${l.role}${l.name ? ` ${mdCode(l.name)}` : ''}: ${mdCode(l.selector)}`,
      ),
      ...more('landmarks', inv.landmarks.length),
    ],
  );
  const byName = new Map<string, Set<string>>();
  for (const l of inv.links) {
    const key = l.name.toLowerCase();
    byName.set(key, (byName.get(key) ?? new Set()).add(l.href));
  }
  section(
    'Links',
    ['2.4.4', '2.4.9', '3.2.5'],
    'Read the link names out of context: does each say where it goes, alone or with its sentence? Links marked "same name, different places" need telling apart; links opening a new window should say so.',
    [
      ...inv.links.map((l) => {
        const notes = [
          l.name === '' ? 'no name' : '',
          l.name !== '' && (byName.get(l.name.toLowerCase())?.size ?? 0) > 1
            ? 'same name, different places'
            : '',
          l.newWindow ? 'opens a new window' : '',
        ].filter(Boolean);
        return `- ${l.name ? mdCode(l.name) : '(no name)'} to ${mdText(l.href)}${notes.length > 0 ? `: ${notes.join(', ')}` : ''}`;
      }),
      ...more('links', inv.links.length),
    ],
  );
  section(
    'Buttons and other controls',
    ['4.1.2', '2.5.3', '2.4.6'],
    'Does each control have a name, role and state a screen reader announces correctly? Controls marked "name does not include the visible text" fail 2.5.3 when the visible text is its label.',
    [
      ...inv.controls.map((c) => {
        const visible = c.visibleText.trim().toLowerCase();
        const mismatch = visible !== '' && !c.name.toLowerCase().includes(visible);
        return `- ${c.role} ${c.name ? mdCode(c.name) : '(no name)'}: ${mdCode(c.selector)}${mismatch ? `; name does not include the visible text ${mdCode(c.visibleText)}` : ''}`;
      }),
      ...more('controls', inv.controls.length),
    ],
  );
  section(
    'Form fields',
    ['1.3.1', '1.3.5', '3.3.1', '3.3.2', '3.3.3', '3.3.4', '3.3.7', '3.3.8'],
    'Check labels and instructions, required fields, autocomplete values for personal data, then submit with errors (without completing a real transaction) to check how errors are identified and explained. Note any step that asks again for information given before, and how sign-in works.',
    [
      ...inv.forms.map((f) => {
        const parts = [
          f.label ? `label ${mdCode(f.label)}` : 'no label',
          f.hasLabelElement ? '' : 'no label element',
          f.required ? 'required' : '',
          f.autocomplete ? `autocomplete ${mdCode(f.autocomplete)}` : '',
          f.instructions ? `instructions ${mdCode(f.instructions)}` : '',
          f.placeholder && !f.label ? `placeholder only ${mdCode(f.placeholder)}` : '',
        ].filter(Boolean);
        return `- ${f.type} ${mdCode(f.selector)}: ${parts.join(', ')}`;
      }),
      ...more('forms', inv.forms.length),
    ],
  );
  const focus = page.states.find((s) => s.focusOrder)?.focusOrder;
  section(
    'Focus order',
    ['2.4.3', '2.4.7', '2.4.11', '2.1.1', '2.1.2'],
    'Tab through the page: does focus follow a logical order, stay visible and unobscured, reach every control and never get stuck?',
    focus
      ? [
          `- The scanner recorded ${plural(focus.stops, 'focus stop')}${focus.complete ? ', round the whole page' : ''}${focus.trapped ? '; focus looked trapped' : ''}.`,
          ...(focus.screenshot
            ? [`- Focus order sheet: [${mdText(focus.screenshot)}](<../../${focus.screenshot}>)`]
            : []),
          ...focus.sequence
            .slice(0, 50)
            .map(
              (s, i) =>
                `- Stop ${String(i + 1)}: ${s.label ? mdCode(s.label) : '(no label)'} ${mdCode(s.selector)}${s.excluded ? ' (cookie banner)' : ''}`,
            ),
          ...(focus.sequence.length > 50
            ? [`- And ${String(focus.sequence.length - 50)} more stops.`]
            : []),
        ]
      : [],
  );
  section(
    'Dialogs, menus, tabs and other widgets',
    ['4.1.2', '4.1.3', '2.1.1', '2.4.3'],
    'Open and use each one with the keyboard and a screen reader: expected keys, focus moving into and back from dialogs, states announced, and status messages read without moving focus.',
    [
      ...inv.dynamic.map(
        (d) =>
          `- ${d.kind}${d.name ? ` ${mdCode(d.name)}` : ''}: ${mdCode(d.selector)}${d.shown ? '' : ' (hidden when scanned)'}`,
      ),
      ...more('dynamic', inv.dynamic.length),
    ],
  );
  const targets = results.issues.filter(
    (i) => onPage(i, page.number) && i.criteria.includes('2.5.8'),
  );
  section(
    'Pointer and touch',
    ['2.5.1', '2.5.2', '2.5.7', '2.5.8'],
    'Can everything done by dragging or with gestures also be done with a single tap or click? Are targets big enough or spaced apart? Do actions happen on release, not on press?',
    [
      ...inv.pointer.map(
        (p) => `- ${p.kind}${p.name ? ` ${mdCode(p.name)}` : ''}: ${mdCode(p.selector)}`,
      ),
      ...more('pointer', inv.pointer.length),
      ...targets.map(
        (i) => `- Target size: issue ${String(i.id)}, ${plural(i.nodes.length, 'element')}`,
      ),
    ],
  );
  section(
    'Time limits and moving content',
    ['2.2.1', '2.2.2', '2.2.6'],
    'Can users turn off, adjust or extend each time limit, and pause moving or updating content? Wait on the page to see whether a session warning appears.',
    [
      ...inv.timing.map((t) => `- ${t.kind}: ${mdText(t.text)} ${mdCode(t.selector)}`),
      ...more('timing', inv.timing.length),
    ],
  );
  section(
    'Content on hover or focus',
    ['1.4.13'],
    'Can content shown on hover or focus be dismissed without moving the pointer or focus, hovered itself, and does it stay until dismissed?',
    [
      ...inv.hover.map((h) => `- ${h.kind}: ${mdText(h.text)} ${mdCode(h.selector)}`),
      ...more('hover', inv.hover.length),
    ],
  );
  const colour = results.issues.filter(
    (i) =>
      !i.bestPractice &&
      onPage(i, page.number) &&
      i.criteria.some((c) => c === '1.4.1' || c === '1.4.3' || c === '1.4.6' || c === '1.4.11'),
  );
  section(
    'Colour and contrast',
    ['1.4.1', '1.4.3', '1.4.11'],
    'Check text over images and gradients, focus indicators, input borders, icons, charts and status indicators with a contrast analyser, and anything that relies on colour alone.',
    colour.map(
      (i) =>
        `- Issue ${String(i.id)}: ${mdText(i.help)}, ${i.outcome === 'fail' ? 'fail' : 'needs review'}, ${plural(i.nodes.length, 'element')}`,
    ),
  );
  section(
    'Data tables',
    ['1.3.1'],
    'Do data tables have header cells associated with their data and a caption or name? Tables marked as layout have no header cells; check whether they hold data.',
    [
      ...inv.tables.map(
        (t) =>
          `- ${t.caption ? mdCode(t.caption) : '(no caption)'}: ${plural(t.rows, 'row')}, ${plural(t.headers, 'header cell')}${t.layout ? ', looks like a layout table' : ''}: ${mdCode(t.selector)}`,
      ),
      ...more('tables', inv.tables.length),
    ],
  );
  section(
    'Language',
    ['3.1.1', '3.1.2'],
    `The page language is ${inv.pageLang ? mdCode(inv.pageLang) : 'not set'}. Does it match the page, and are passages in other languages marked with their own?`,
    [
      ...inv.language.map((l) => `- ${mdCode(l.lang)}: ${mdText(l.text)} ${mdCode(l.selector)}`),
      ...more('language', inv.language.length),
    ],
  );
  const en = results.standards.some((s) => s.id === 'en-301-549-3.2.1');
  section(
    'Documents to audit separately',
    [],
    `Downloadable documents are not audited by the scanner. Check each against WCAG${en ? ' and EN 301 549 clause 10' : ''}, or note that it is out of scope.`,
    [
      ...inv.documents.map(
        (d) =>
          `- ${d.type.toUpperCase()} ${d.name ? mdCode(d.name) : '(no name)'}: ${mdText(d.href)}`,
      ),
      ...more('documents', inv.documents.length),
    ],
  );
  return `${out.join('\n')}\n`;
}

function standardsGuide(results: ScanResults): string {
  const out: string[] = [];
  out.push(`# Requirements outside WCAG: ${mdText(siteLabel(results))}`, '');
  out.push(
    'The requirements of the standards and laws chosen that WCAG does not cover, to check by hand. Conditional requirements apply only when their condition is met; record "not applicable" otherwise. Not legal advice: check the sources, and the law that applies to the site.',
    '',
  );
  for (const s of results.standards) {
    out.push(`## ${mdText(s.name)}`, '');
    out.push(
      `Sources: ${s.sources.map((src) => mdLink(src.title, src.url)).join('; ')}. Last checked against them: ${s.lastReviewed}.`,
      '',
    );
    if (s.requirements.length === 0) {
      out.push('No requirements outside WCAG.', '');
      continue;
    }
    for (const r of s.requirements) {
      const id = /^[\dA-Z]/.test(r.id) ? `${r.id} ` : '';
      out.push(`### ${mdText(`${id}${r.title}`)}`, '');
      out.push(`- Applies: ${r.applies === 'always' ? 'always' : mdText(r.condition)}`);
      out.push(`- What to check: ${mdText(r.check)}`);
      const found = requirementFinding(r, results);
      if (found) out.push(`- What the scanner found (check it): ${mdText(found)}`);
      out.push('', ...RESULT_LINES);
    }
  }
  return `${out.join('\n')}\n`;
}

/** The files of the manual audit guidelines, under manual/ in the output folder. */
export function renderManual(results: ScanResults): ManualFile[] {
  const files: ManualFile[] = [
    { path: 'manual/README.md', content: readme(results) },
    { path: 'manual/checklist.md', content: checklist(results) },
    { path: 'manual/checklist.csv', content: checklistCsv(results) },
    { path: 'manual/report-template.md', content: reportTemplate(results) },
  ];
  const statement = statementDraft(results);
  if (statement) files.push({ path: 'manual/statement-draft.md', content: statement });
  if (results.standards.length > 0) {
    files.push({ path: 'manual/standards.md', content: standardsGuide(results) });
  }
  for (const p of results.pages.filter((pg) => pg.status === 'scanned')) {
    files.push({ path: pageFile(p), content: pageGuide(p, results) });
  }
  return files;
}
