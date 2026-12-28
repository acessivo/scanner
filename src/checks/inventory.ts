import type { Page } from 'playwright';

import { runInPage } from '../browser/consent-page.js';
import { INVENTORY_KINDS } from '../model/types.js';
import type { InventoryKind, PageInventory } from '../model/types.js';
import { INVENTORY } from './inventory-page.js';

/** Most items kept in each list of the page inventory. */
export const INVENTORY_MAX = 200;

interface RawInventory {
  pageLang: string;
  lists: Partial<Record<InventoryKind, unknown[]>>;
  counts: Partial<Record<InventoryKind, number>>;
}

/** Takes the page inventory of the main frame (SCANNER.md section 8). */
export async function takeInventory(page: Page): Promise<PageInventory> {
  const raw = await runInPage<RawInventory>(page.mainFrame(), INVENTORY, { max: INVENTORY_MAX });
  const lists = Object.fromEntries(INVENTORY_KINDS.map((k) => [k, raw.lists[k] ?? []]));
  const counts = Object.fromEntries(INVENTORY_KINDS.map((k) => [k, raw.counts[k] ?? 0]));
  return {
    pageLang: raw.pageLang,
    ...lists,
    counts,
  } as PageInventory;
}
