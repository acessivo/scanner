import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ScanResults } from '../model/types.js';
import { renderCsv } from './csv.js';
import { renderHtml } from './html.js';
import { renderMarkdown } from './markdown.js';

export const REPORT_FORMATS = ['html', 'md', 'json', 'csv'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export const REPORT_FILES: Record<ReportFormat, string> = {
  html: 'report.html',
  json: 'results.json',
  csv: 'issues.csv',
  md: 'report.md',
};

export function renderJson(results: ScanResults): string {
  return `${JSON.stringify(results, null, 2)}\n`;
}

const RENDERERS: Record<ReportFormat, (r: ScanResults) => string> = {
  html: renderHtml,
  json: renderJson,
  csv: renderCsv,
  md: renderMarkdown,
};

/** Writes the chosen report formats into outDir and returns the paths written. */
export async function writeReports(
  results: ScanResults,
  outDir: string,
  formats: readonly ReportFormat[] = REPORT_FORMATS,
): Promise<string[]> {
  const written: string[] = [];
  for (const format of formats) {
    const path = join(outDir, REPORT_FILES[format]);
    await writeFile(path, RENDERERS[format](results), 'utf8');
    written.push(path);
  }
  return written;
}
