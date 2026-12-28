import { readDataFile } from './load.js';

/** Ways of checking a criterion by hand. */
export type ManualMethod =
  | 'keyboard'
  | 'screen-reader'
  | 'zoom'
  | 'contrast'
  | 'code'
  | 'visual'
  | 'content'
  | 'settings'
  | 'pointer'
  | 'timing'
  | 'media'
  | 'forms'
  | 'viewport';

/**
 * Parts of the page inventory, the focus order sheet and the colour items
 * that help with a criterion.
 */
export type ManualInventory =
  | 'images'
  | 'media'
  | 'headings'
  | 'landmarks'
  | 'links'
  | 'controls'
  | 'forms'
  | 'focus-order'
  | 'dynamic'
  | 'pointer'
  | 'timing'
  | 'hover'
  | 'colour'
  | 'documents'
  | 'language'
  | 'tables';

/** How to check one success criterion by hand. */
export interface ManualCheck {
  /** Success criterion number. */
  id: string;
  /** What to look at and what the criterion asks for. */
  check: string;
  /** Ways of checking it, the most important first. */
  how: ManualMethod[];
  pass: string;
  fail: string;
  /** Parts of the page inventory that help with it. */
  inventory: ManualInventory[];
}

export interface ManualData {
  title: string;
  description: string;
  lastReviewed: string;
  methods: Record<ManualMethod, string>;
  inventory: Record<ManualInventory, string>;
  criteria: ManualCheck[];
}

let cache: ManualData | undefined;

export function manualData(): ManualData {
  cache ??= readDataFile('manual.json') as ManualData;
  return cache;
}

export function manualCheck(id: string): ManualCheck | undefined {
  return manualData().criteria.find((c) => c.id === id);
}
