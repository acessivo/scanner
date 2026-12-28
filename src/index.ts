export { version } from './version.js';
export { scan, DEFAULTS, userAgentSuffix } from './scan.js';
export type { ScanOptions } from './scan.js';
export {
  writeReports,
  writeManual,
  renderManual,
  renderReports,
  REPORT_FORMATS,
  REPORT_FILES,
} from './reports/index.js';
export type { RenderedReport, ReportFormat } from './reports/index.js';
export { createOutputDir, useOutputDir, DEFAULT_OUTPUT_BASE } from './output.js';
export { exitCodeFor, EXIT_CODES } from './exit-codes.js';
export { UsageError, ScanError } from './errors.js';
export { compare } from './model/compare.js';
export type { ComparableResults } from './model/compare.js';
export { DISCLAIMER } from './model/disclaimer.js';
export { RESULTS_SCHEMA_VERSION, IMPACTS } from './model/types.js';
export type * from './model/types.js';
export type { WcagLevel, WcagVersion } from './data/wcag.js';
