export { version } from './version.js';
export { scan, discoverPages, DEFAULTS, userAgentSuffix } from './scan.js';
export type { DiscoverPagesOptions, DiscoveredPages, ScanOptions } from './scan.js';
export type { SampledPage } from './discovery/sample.js';
export {
  writeReports,
  writeManual,
  renderManual,
  renderReports,
  REPORT_FORMATS,
  REPORT_FILES,
  writeAuditReports,
  renderAuditReports,
  AUDIT_REPORT_FORMATS,
  AUDIT_REPORT_FILES,
} from './reports/index.js';
export type {
  AuditReportFormat,
  AuditReportOptions,
  RenderedAuditReport,
  RenderedReport,
  ReportFormat,
} from './reports/index.js';
export { AUDIT_SCHEMA_VERSION } from './model/audit-types.js';
export type * from './model/audit-types.js';
export { checkAudit, auditView } from './model/audit.js';
export { createOutputDir, useOutputDir, DEFAULT_OUTPUT_BASE } from './output.js';
export { exitCodeFor, EXIT_CODES } from './exit-codes.js';
export { UsageError, ScanError } from './errors.js';
export { compare } from './model/compare.js';
export type { ComparableResults } from './model/compare.js';
export { DISCLAIMER } from './model/disclaimer.js';
export { RESULTS_SCHEMA_VERSION, IMPACTS } from './model/types.js';
export type * from './model/types.js';
export type { WcagLevel, WcagVersion } from './data/wcag.js';
