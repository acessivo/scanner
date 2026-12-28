import { readDataFile } from './load.js';

/** The items of a model accessibility statement the scanner looks for. */
export const STATEMENT_ITEMS = [
  'compliance',
  'standard',
  'nonAccessible',
  'disproportionateBurden',
  'outOfScope',
  'prepared',
  'reviewed',
  'method',
  'feedback',
  'enforcement',
] as const;
export type StatementItem = (typeof STATEMENT_ITEMS)[number];

export interface StatementsData {
  title: string;
  description: string;
  lastReviewed: string;
  sources: string[];
  /** Words in a page's title or main heading that name an accessibility statement. */
  page: string;
  /** Words in an address that point to an accessibility statement. */
  address: string;
  /** Wording of each item, as a regular expression. */
  items: Record<StatementItem, string>;
}

let cache: StatementsData | undefined;

export function statementsData(): StatementsData {
  cache ??= readDataFile('statements.json') as StatementsData;
  return cache;
}
