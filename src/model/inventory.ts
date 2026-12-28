import { INVENTORY_KINDS } from './types.js';
import type { InventoryKind, PageInventory } from './types.js';

/** Most items kept in each list of the page inventory. */
export const INVENTORY_MAX = 200;

/** What the inventory page script returns. */
export interface RawInventory {
  pageLang: string;
  lists: Partial<Record<InventoryKind, unknown[]>>;
  counts: Partial<Record<InventoryKind, number>>;
}

/**
 * Turns what the inventory page script returns into the page inventory of
 * the results model, with every list and count present. Browser-safe, so
 * the Acessivo Audit extension builds the same inventory as the scanner.
 */
export function toInventory(raw: RawInventory): PageInventory {
  const lists = Object.fromEntries(INVENTORY_KINDS.map((k) => [k, raw.lists[k] ?? []]));
  const counts = Object.fromEntries(INVENTORY_KINDS.map((k) => [k, raw.counts[k] ?? 0]));
  return { pageLang: raw.pageLang, ...lists, counts } as PageInventory;
}
