import type { Page } from 'playwright';

import { runInPage } from '../browser/consent-page.js';
import { INVENTORY_MAX, toInventory } from '../model/inventory.js';
import type { RawInventory } from '../model/inventory.js';
import type { PageInventory } from '../model/types.js';
import { INVENTORY } from './inventory-page.js';

export { INVENTORY_MAX } from '../model/inventory.js';

/** Takes the page inventory of the main frame (SCANNER.md section 8). */
export async function takeInventory(page: Page): Promise<PageInventory> {
  const raw = await runInPage<RawInventory>(page.mainFrame(), INVENTORY, { max: INVENTORY_MAX });
  return toInventory(raw);
}
