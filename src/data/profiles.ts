import { readDataFile } from './load.js';
import { standard, standardsData } from './standards.js';
import type { Standard } from './standards.js';
import { WCAG_LEVELS, WCAG_VERSIONS } from './wcag.js';
import type { WcagLevel, WcagVersion } from './wcag.js';

/** A named selection of a WCAG version and level and the standards to report on. */
export interface Profile {
  id: string;
  name: string;
  description: string;
  /** The WCAG version and level the scan runs at, at least. */
  wcag: { version: WcagVersion; level: WcagLevel };
  /** Ids of entries in data/standards.json, in report order. */
  standards: string[];
}

export interface ProfilesData {
  title: string;
  description: string;
  lastReviewed: string;
  profiles: Profile[];
}

export const DEFAULT_PROFILE = 'wcag22-aa';

let cache: ProfilesData | undefined;

export function profilesData(): ProfilesData {
  cache ??= readDataFile('profiles.json') as ProfilesData;
  return cache;
}

export function profile(id: string): Profile | undefined {
  return profilesData().profiles.find((p) => p.id === id);
}

const later = <T>(order: readonly T[], a: T, b: T): T =>
  order.indexOf(a) >= order.indexOf(b) ? a : b;

/** What a set of profiles and any WCAG version and level asked for come to. */
export interface ProfileSelection {
  /** The profile ids, without repeats. */
  profiles: string[];
  /** The highest WCAG version and level among the profiles and those asked for. */
  wcagVersion: WcagVersion;
  level: WcagLevel;
  /** The standards of every profile, once each, in the order of data/standards.json. */
  standards: Standard[];
}

/**
 * Combines profiles: the scan runs once at the highest WCAG version and
 * level among them and any version and level asked for. Throws on an
 * unknown profile id, with the list of known ones.
 */
export function selectProfiles(
  ids: readonly string[],
  asked: { wcagVersion?: WcagVersion | undefined; level?: WcagLevel | undefined } = {},
): ProfileSelection {
  const unique = [...new Set(ids)];
  const found = unique.map((id) => {
    const p = profile(id);
    if (!p) {
      throw new Error(
        `Unknown profile: ${id}. Known profiles: ${profilesData()
          .profiles.map((k) => k.id)
          .join(', ')}.`,
      );
    }
    return p;
  });
  let wcagVersion = asked.wcagVersion ?? found[0]?.wcag.version ?? '2.2';
  let level = asked.level ?? found[0]?.wcag.level ?? 'AA';
  for (const p of found) {
    wcagVersion = later(WCAG_VERSIONS, wcagVersion, p.wcag.version);
    level = later(WCAG_LEVELS, level, p.wcag.level);
  }
  const wanted = new Set(found.flatMap((p) => p.standards));
  const standards = [...wanted]
    .map((id) => standard(id))
    .filter((s): s is Standard => s !== undefined);
  return { profiles: unique, wcagVersion, level, standards: orderStandards(standards) };
}

function orderStandards(list: Standard[]): Standard[] {
  const order = standardsData().standards.map((s) => s.id);
  return [...list].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}
