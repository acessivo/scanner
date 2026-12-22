/** Invalid options or configuration: exit code 2 in the command line tool. */
export class UsageError extends Error {
  override name = 'UsageError';
}

/** The scan could not complete: exit code 3 in the command line tool. */
export class ScanError extends Error {
  override name = 'ScanError';
}
