import { readDataFile } from './load.js';

export type WcagVersion = '2.0' | '2.1' | '2.2';
export type WcagLevel = 'A' | 'AA' | 'AAA';

export const WCAG_VERSIONS: readonly WcagVersion[] = ['2.0', '2.1', '2.2'];
export const WCAG_LEVELS: readonly WcagLevel[] = ['A', 'AA', 'AAA'];

export interface Criterion {
  /** Success criterion number, for example "1.4.10". */
  id: string;
  name: string;
  level: WcagLevel;
  principle: string;
  /** Guideline number, for example "1.4". */
  guideline: string;
  introducedIn: WcagVersion;
  removedIn?: WcagVersion;
  note?: string;
  /** Names used by earlier versions, keyed by version. */
  formerNames?: Partial<Record<WcagVersion, string>>;
  understanding: string;
  howToMeet: string;
}

export interface Guideline {
  id: string;
  name: string;
  principle: string;
}

export interface WcagData {
  title: string;
  sources: string[];
  license: string;
  lastReviewed: string;
  principles: { id: string; name: string }[];
  guidelines: Guideline[];
  criteria: Criterion[];
}

let cache: WcagData | undefined;

export function wcagData(): WcagData {
  cache ??= readDataFile('wcag.json') as WcagData;
  return cache;
}

const versionRank = (v: WcagVersion): number => WCAG_VERSIONS.indexOf(v);
const levelRank = (l: WcagLevel): number => WCAG_LEVELS.indexOf(l);

/** Whether a criterion is part of a WCAG version, whatever its level. */
export function inVersion(c: Criterion, version: WcagVersion): boolean {
  return (
    versionRank(c.introducedIn) <= versionRank(version) &&
    (c.removedIn === undefined || versionRank(c.removedIn) > versionRank(version))
  );
}

/** The success criteria a scan at this version and level reports against. */
export function criteriaInScope(version: WcagVersion, level: WcagLevel): Criterion[] {
  return wcagData().criteria.filter(
    (c) => inVersion(c, version) && levelRank(c.level) <= levelRank(level),
  );
}

export function criterion(id: string): Criterion | undefined {
  return wcagData().criteria.find((c) => c.id === id);
}

/** The criterion name in a given version, for criteria renamed later. */
export function criterionName(c: Criterion, version: WcagVersion): string {
  return c.formerNames?.[version] ?? c.name;
}

/** Sorts criterion numbers such as "1.4.3" and "1.4.10" in numeric order. */
export function compareCriteria(a: string, b: string): number {
  return a.localeCompare(b, 'en', { numeric: true });
}

export function isWcagVersion(v: string): v is WcagVersion {
  return (WCAG_VERSIONS as readonly string[]).includes(v);
}

export function isWcagLevel(l: string): l is WcagLevel {
  return (WCAG_LEVELS as readonly string[]).includes(l);
}
