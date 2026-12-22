import { mkdir, readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { UsageError } from './errors.js';

export const DEFAULT_OUTPUT_BASE = 'accessibility-reports';

/** 2026-12-22T17:44:05.123Z to 20261222T174405Z. */
export function compactTimestamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d+Z$/, 'Z');
}

/** A file name friendly version of the host of the first URL. */
export function hostSlug(url: string): string {
  let host: string;
  try {
    host = new URL(url).host;
  } catch {
    host = 'scan';
  }
  return host.replace(/[^A-Za-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '') || 'scan';
}

/**
 * Creates a new, empty output folder: <base>/<host>-<timestamp>, adding -2,
 * -3 and so on if it already exists. Never reuses an existing folder.
 */
export async function createOutputDir(base: string, firstUrl: string, date: Date): Promise<string> {
  await mkdir(base, { recursive: true });
  const stem = `${hostSlug(firstUrl)}-${compactTimestamp(date)}`;
  for (let n = 1; n < 1000; n++) {
    const dir = join(base, n === 1 ? stem : `${stem}-${String(n)}`);
    try {
      await mkdir(dir);
      return dir;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    }
  }
  throw new Error(`Could not create a new output folder in ${base}`);
}

/** Creates the given folder, which must not exist or must be empty. */
export async function useOutputDir(dir: string): Promise<string> {
  await mkdir(dir, { recursive: true });
  const entries = await readdir(dir);
  if (entries.length > 0) {
    throw new UsageError(`The output folder ${dir} is not empty. Choose a new or empty folder.`);
  }
  return dir;
}
