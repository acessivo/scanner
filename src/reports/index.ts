import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { ScanResults } from '../model/types.js';
import { REPORT_FORMATS, renderReports } from './render.js';
import type { ReportFormat } from './render.js';

export { REPORT_FILES, REPORT_FORMATS, renderJson, renderReports } from './render.js';
export type { RenderedReport, ReportFormat } from './render.js';

/** Writes the chosen report formats into outDir and returns the paths written. */
export async function writeReports(
  results: ScanResults,
  outDir: string,
  formats: readonly ReportFormat[] = REPORT_FORMATS,
): Promise<string[]> {
  const written: string[] = [];
  for (const report of renderReports(results, formats)) {
    const path = join(outDir, report.file);
    await writeFile(path, report.content, 'utf8');
    written.push(path);
  }
  return written;
}
