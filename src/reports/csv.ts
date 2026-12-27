import type { ScanResults } from '../model/types.js';

const COLUMNS = [
  'issue',
  'page',
  'page_url',
  'pages',
  'states',
  'engine',
  'rule',
  'outcome',
  'impact',
  'criteria',
  'best_practice',
  'help',
  'help_url',
  'selector',
  'xpath',
  'html',
  'summary',
  'screenshot',
  'fingerprint',
  'baseline',
] as const;

/**
 * Quotes a CSV cell. Cells that a spreadsheet would read as a formula get a
 * leading apostrophe, since snippets come from the scanned site and must not
 * run as formulas when the file is opened.
 */
export function csvCell(value: string | number | boolean | undefined | null): string {
  let text = value === undefined || value === null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) || text !== text.trim() ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * One row per issue and element. page and page_url are the first page of a
 * site-wide issue; pages lists every page the element is on.
 */
export function renderCsv(results: ScanResults): string {
  const rows: string[] = [COLUMNS.join(',')];
  for (const issue of results.issues) {
    for (const node of issue.nodes) {
      const row: Record<(typeof COLUMNS)[number], string | number | boolean | undefined | null> = {
        issue: issue.id,
        page: issue.page,
        page_url: issue.pageUrl,
        pages: (node.pages ?? issue.pages ?? [issue.page]).join('; '),
        states: node.states.join('; '),
        engine: issue.engine,
        rule: issue.ruleId,
        outcome: issue.outcome,
        impact: issue.impact,
        criteria: issue.criteria.join('; '),
        best_practice: issue.bestPractice,
        help: issue.help,
        help_url: issue.helpUrl,
        selector: node.selector,
        xpath: node.xpath,
        html: node.html,
        summary: node.summary,
        screenshot: node.screenshot,
        fingerprint: node.fingerprint,
        baseline: issue.baseline?.status,
      };
      rows.push(COLUMNS.map((c) => csvCell(row[c])).join(','));
    }
  }
  return `${rows.join('\r\n')}\r\n`;
}
