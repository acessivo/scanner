import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import type { AuditFile } from '../model/audit-types.js';
import type { ScanResults } from '../model/types.js';
import { AUDIT_REPORT_FORMATS, renderAuditReports } from './audit.js';
import type { AuditReportFormat, AuditReportOptions } from './audit.js';
import { renderManual } from './manual.js';
import { REPORT_FORMATS, renderReports } from './render.js';
import type { ReportFormat } from './render.js';

export { REPORT_FILES, REPORT_FORMATS, renderJson, renderReports } from './render.js';
export type { RenderedReport, ReportFormat } from './render.js';
export { renderManual } from './manual.js';
export {
  AUDIT_REPORT_FILES,
  AUDIT_REPORT_FORMATS,
  renderAuditCsv,
  renderAuditHtml,
  renderAuditJson,
  renderAuditMarkdown,
  renderAuditReports,
} from './audit.js';
export type { AuditReportFormat, AuditReportOptions, RenderedAuditReport } from './audit.js';
export type { ManualFile } from './manual.js';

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

/**
 * Writes the manual audit guidelines (SCANNER.md section 8) into manual/ in
 * outDir and returns the paths written.
 */
export async function writeManual(results: ScanResults, outDir: string): Promise<string[]> {
  const written: string[] = [];
  for (const file of renderManual(results)) {
    const path = join(outDir, ...file.path.split('/'));
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file.content, 'utf8');
    written.push(path);
  }
  return written;
}

/**
 * Writes the chosen formats of the manual audit report of an audit file
 * into outDir and returns the paths written. Screenshots are linked from
 * evidence/ in outDir, where audit.json keeps them.
 */
export async function writeAuditReports(
  audit: AuditFile,
  outDir: string,
  formats: readonly AuditReportFormat[] = AUDIT_REPORT_FORMATS,
  options: AuditReportOptions = {},
): Promise<string[]> {
  await mkdir(outDir, { recursive: true });
  const written: string[] = [];
  for (const report of renderAuditReports(audit, formats, options)) {
    const path = join(outDir, report.file);
    await writeFile(path, report.content, 'utf8');
    written.push(path);
  }
  return written;
}
