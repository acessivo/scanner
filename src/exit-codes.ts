import { IMPACTS } from './model/types.js';
import type { Impact, Issue, ScanResults } from './model/types.js';

export const EXIT_CODES = {
  /** Completed, with no failure at or above the --fail-on impact. */
  ok: 0,
  /** Completed, with failures at or above the --fail-on impact. */
  failures: 1,
  /** Invalid usage or configuration. */
  usage: 2,
  /** The scan could not complete. */
  scanError: 3,
} as const;

/**
 * Exit code for a completed scan. Only WCAG failures count: best practices
 * and items needing review never fail a build. An issue with an unknown
 * impact counts as failing at every threshold. When the scan was compared
 * with a baseline, only failures with elements the baseline did not report
 * count, and failures on pages the baseline did not scan.
 */
export function exitCodeFor(results: ScanResults, failOn?: Impact): number {
  if (results.summary.pagesScanned === 0) return EXIT_CODES.scanError;
  if (failOn === undefined) return EXIT_CODES.ok;
  return hasFailingIssue(results.issues, failOn) ? EXIT_CODES.failures : EXIT_CODES.ok;
}

/** Whether an issue counts against --fail-on (see exitCodeFor). */
export function hasFailingIssue(issues: Issue[], failOn: Impact): boolean {
  const threshold = IMPACTS.indexOf(failOn);
  return issues.some(
    (i) =>
      i.outcome === 'fail' &&
      !i.bestPractice &&
      (i.baseline === undefined ||
        i.baseline.status === 'not-compared' ||
        i.baseline.newElements > 0) &&
      (i.impact === null || IMPACTS.indexOf(i.impact) <= threshold),
  );
}
