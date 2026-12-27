import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { Page } from 'playwright';

/** The part of an element's inline style changed for screenshots. */
interface Styled {
  style: { outline: string; outlineOffset: string };
}

const OUTLINE = '3px solid #c00000';
const PADDING = 12;

/** Writes a full page screenshot and returns its path relative to outDir. */
export async function pageScreenshot(page: Page, outDir: string, name: string): Promise<string> {
  const rel = `evidence/${name}.png`;
  await mkdir(join(outDir, 'evidence'), { recursive: true });
  await page.screenshot({ path: join(outDir, rel), fullPage: true, timeout: 15_000 });
  return rel;
}

/** Writes a screenshot of what is on screen and returns its path relative to outDir. */
export async function viewportScreenshot(
  page: Page,
  outDir: string,
  name: string,
): Promise<string> {
  const rel = `evidence/${name}.png`;
  await mkdir(join(outDir, 'evidence'), { recursive: true });
  await page.screenshot({ path: join(outDir, rel), timeout: 15_000 });
  return rel;
}

/**
 * Screenshots one element with a visible outline and some space around it.
 * Returns undefined when the element cannot be found or has no size, for
 * example when it is hidden, inside an iframe or in a shadow root.
 */
export async function elementScreenshot(
  page: Page,
  selector: string,
  outDir: string,
  name: string,
): Promise<string | undefined> {
  if (selector.includes(' >>> ')) return undefined;
  const handle = await page
    .locator(`css=${selector}`)
    .first()
    .elementHandle({ timeout: 1_000 })
    .catch(() => null);
  if (!handle) return undefined;
  try {
    await handle.scrollIntoViewIfNeeded({ timeout: 1_000 }).catch(() => undefined);
    const box = await handle.boundingBox();
    if (!box || box.width < 1 || box.height < 1) return undefined;
    const previous = await handle.evaluate((el, outline) => {
      const style = (el as unknown as Styled).style;
      const old = [style.outline, style.outlineOffset] as const;
      style.outline = outline;
      style.outlineOffset = '2px';
      return old;
    }, OUTLINE);
    const viewport = page.viewportSize() ?? { width: 1280, height: 800 };
    const after = (await handle.boundingBox()) ?? box;
    const x = Math.max(0, after.x - PADDING);
    const y = Math.max(0, after.y - PADDING);
    const clip = {
      x,
      y,
      width: Math.max(1, Math.min(after.width + PADDING * 2, viewport.width - x)),
      height: Math.max(1, Math.min(after.height + PADDING * 2, viewport.height - y)),
    };
    const rel = `evidence/${name}.png`;
    await mkdir(join(outDir, 'evidence'), { recursive: true });
    await page.screenshot({ path: join(outDir, rel), clip, timeout: 5_000 });
    await handle.evaluate((el, [outline, offset]) => {
      const style = (el as unknown as Styled).style;
      style.outline = outline;
      style.outlineOffset = offset;
    }, previous);
    return rel;
  } catch {
    return undefined;
  } finally {
    await handle.dispose();
  }
}
