import type { ScanResults } from '../model/types.js';
import { renderCsv } from './csv.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';
import { renderSarif } from './sarif.js';

/**
 * The report writers, returning the contents of each file instead of writing
 * it, so they run in browsers too (see src/core.ts). Writing the files is
 * done by writeReports() in index.ts.
 */

export const REPORT_FORMATS = ['html', 'md', 'json', 'csv', 'sarif'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_FILES: Record<ReportFormat, string> = {
  html: 'report.html',
  json: 'results.json',
  csv: 'issues.csv',
  md: 'report.md',
  sarif: 'results.sarif',
};

export function renderJson(results: ScanResults): string {
  return `${JSON.stringify(results, null, 2)}\n`;
}

const RENDERERS: Record<ReportFormat, (r: ScanResults) => string> = {
  html: renderHtml,
  json: renderJson,
  csv: renderCsv,
  md: renderMarkdown,
  sarif: renderSarif,
};

/** One report file: its format, file name and contents. */
export interface RenderedReport {
  format: ReportFormat;
  file: string;
  content: string;
}

/** Renders the chosen report formats, in the order given. */
export function renderReports(
  results: ScanResults,
  formats: readonly ReportFormat[] = REPORT_FORMATS,
): RenderedReport[] {
  return formats.map((format) => ({
    format,
    file: REPORT_FILES[format],
    content: RENDERERS[format](results),
  }));
}
