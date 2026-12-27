// The layout checks (SCANNER.md section 6): reflow at 320 CSS pixels, text
// at 200 percent zoom, WCAG text spacing on desktop, and orientation on
// mobile. Each changes the page's viewport or styles, checks, takes its
// evidence and puts the page back.

import type { Page } from 'playwright';

import { runInPage } from '../browser/consent-page.js';
import type { PageIssue } from '../engines/axe.js';
import type { Viewport } from '../model/types.js';
import {
  CLIPPED,
  HORIZONTAL,
  ORIENTATION,
  SETTLE,
  TEXT_SPACING_OFF,
  TEXT_SPACING_ON,
} from './layout-page.js';
import { ownIssue, ownRule } from './rules.js';

/** The width WCAG 1.4.10 asks content to reflow at, with the height of 1280 by 1024 at 400 percent. */
export const REFLOW_VIEWPORT: Viewport = { width: 320, height: 256 };
/** Elements reported per check. */
const MAX_NODES = 10;

export const DESKTOP_LAYOUT_RULES = [
  'reflow-scroll',
  'reflow-clipped',
  'resize-text-clipped',
  'text-spacing-clipped',
] as const;
export const MOBILE_LAYOUT_RULES = ['orientation-locked'] as const;

interface Node {
  selector: string;
  html: string;
  summary: string;
}

interface Clipped {
  selector: string;
  html: string;
  text: string;
}

interface Horizontal {
  scrolls: boolean;
  width: number;
  scrollWidth: number;
  offenders: {
    selector: string;
    html: string;
    tag: string;
    right: number;
    twoD: boolean;
  }[];
}

interface OrientationView {
  textLength: number;
  rotated: string | null;
  message: { selector: string; html: string; text: string } | null;
}

export interface LayoutOptions {
  inScope: (criterion: string) => boolean;
  /** Selectors of parts left out of the checks, such as a cookie banner left showing. */
  exclude: string[];
  /** Takes element screenshots for issues while the page is in the changed layout. */
  capture: (issues: PageIssue[]) => Promise<void>;
}

export interface LayoutResult {
  issues: PageIssue[];
  applied: string[];
}

const settle = (page: Page): Promise<boolean> =>
  runInPage<boolean>(page.mainFrame(), SETTLE).catch(() => false);
const clipped = (page: Page): Promise<Clipped[]> =>
  runInPage<Clipped[]>(page.mainFrame(), CLIPPED).catch(() => []);

function makeIssue(
  id: string,
  outcome: 'fail' | 'needs-review',
  nodes: Node[],
  inScope: (c: string) => boolean,
): PageIssue[] {
  if (nodes.length === 0) return [];
  const i = ownIssue(id, outcome, nodes.slice(0, MAX_NODES));
  return [{ ...i, criteria: i.criteria.filter(inScope) }];
}

const runs = (id: string, inScope: (c: string) => boolean): boolean =>
  ownRule(id)?.criteria.some(inScope) ?? false;

const notExcluded =
  (exclude: string[]) =>
  (n: { selector: string }): boolean =>
    !exclude.some((e) => n.selector === e || n.selector.startsWith(`${e} `));

/** Text cut off now that was not cut off before. */
function newlyClipped(before: Clipped[], after: Clipped[], exclude: string[]): Clipped[] {
  const known = new Set(before.map((c) => c.selector));
  return after.filter((c) => !known.has(c.selector)).filter(notExcluded(exclude));
}

const clippedSummary = (how: string) => (c: Clipped) => ({
  selector: c.selector,
  html: c.html,
  summary: `${how}, the text of this element is cut off: its content is larger than the element, which hides the overflow. Text: "${c.text}".`,
});

/**
 * Desktop checks: reflow at 320 CSS pixels (1.4.10), text at 200 percent
 * zoom (1.4.4) and WCAG text spacing (1.4.12). Zoom is emulated by halving
 * the viewport, which is what browser zoom does to the CSS pixels a page
 * has. The page is put back to its viewport at the end.
 */
export async function desktopLayoutChecks(
  page: Page,
  viewport: Viewport,
  options: LayoutOptions,
): Promise<LayoutResult> {
  const { inScope, exclude, capture } = options;
  const issues: PageIssue[] = [];
  const applied: string[] = [];
  const base = await clipped(page);
  try {
    if (runs('reflow-scroll', inScope)) {
      await page.setViewportSize(REFLOW_VIEWPORT);
      await settle(page);
      const h = await runInPage<Horizontal>(page.mainFrame(), HORIZONTAL).catch(() => undefined);
      if (h) {
        applied.push('reflow-scroll', 'reflow-clipped');
        const offenders = h.offenders.filter(notExcluded(exclude));
        const found: PageIssue[] = [];
        if (h.scrolls) {
          // Data tables, images, maps and code may need two-dimensional layout.
          const certain = offenders.some((o) => !o.twoD);
          found.push(
            ...makeIssue(
              'reflow-scroll',
              certain ? 'fail' : 'needs-review',
              (offenders.length > 0
                ? offenders
                : [{ selector: 'html', html: '<html>', right: h.scrollWidth, twoD: false }]
              ).map((o) => ({
                selector: o.selector,
                html: o.html,
                summary: `At ${String(REFLOW_VIEWPORT.width)} CSS pixels wide, the page is ${String(h.scrollWidth)} pixels wide and scrolls sideways; this element reaches ${String(o.right)} pixels.${o.twoD ? ' It may be content that needs two-dimensional layout, such as a data table, image or code, which WCAG allows to scroll.' : ''}`,
              })),
              inScope,
            ),
          );
        }
        found.push(
          ...makeIssue(
            'reflow-clipped',
            'needs-review',
            newlyClipped(base, await clipped(page), exclude).map(
              clippedSummary(`At ${String(REFLOW_VIEWPORT.width)} CSS pixels wide`),
            ),
            inScope,
          ),
        );
        await capture(found);
        issues.push(...found);
      }
    }
    if (runs('resize-text-clipped', inScope)) {
      await page.setViewportSize({
        width: Math.round(viewport.width / 2),
        height: Math.round(viewport.height / 2),
      });
      await settle(page);
      applied.push('resize-text-clipped');
      const found = makeIssue(
        'resize-text-clipped',
        'needs-review',
        newlyClipped(base, await clipped(page), exclude).map(clippedSummary('At 200 percent zoom')),
        inScope,
      );
      await capture(found);
      issues.push(...found);
    }
  } finally {
    await page.setViewportSize(viewport).catch(() => undefined);
    await settle(page);
  }
  if (runs('text-spacing-clipped', inScope)) {
    try {
      await runInPage(page.mainFrame(), TEXT_SPACING_ON);
      await settle(page);
      applied.push('text-spacing-clipped');
      const found = makeIssue(
        'text-spacing-clipped',
        'needs-review',
        newlyClipped(base, await clipped(page), exclude).map(
          clippedSummary(
            'With the WCAG text spacing (line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph spacing 2em)',
          ),
        ),
        inScope,
      );
      await capture(found);
      issues.push(...found);
    } finally {
      await runInPage(page.mainFrame(), TEXT_SPACING_OFF).catch(() => undefined);
      await settle(page);
    }
  }
  return { issues, applied };
}

/**
 * Mobile check: turns the phone to landscape and back, and reports content
 * locked to one orientation (1.3.4): a message asking to rotate the device,
 * a page rotated with a transform, or most of the text disappearing.
 */
export async function orientationCheck(
  page: Page,
  viewport: Viewport,
  options: LayoutOptions,
): Promise<LayoutResult> {
  const { inScope, capture } = options;
  if (!runs('orientation-locked', inScope)) return { issues: [], applied: [] };
  const read = (): Promise<OrientationView | undefined> =>
    runInPage<OrientationView>(page.mainFrame(), ORIENTATION).catch(() => undefined);
  const portrait = await read();
  const turned = { width: viewport.height, height: viewport.width };
  let landscape: OrientationView | undefined;
  const nodes: Node[] = [];
  try {
    await page.setViewportSize(turned);
    await settle(page);
    landscape = await read();
    if (portrait && landscape) {
      const views: [string, OrientationView, OrientationView][] = [
        ['portrait', portrait, landscape],
        ['landscape', landscape, portrait],
      ];
      for (const [name, view, other] of views) {
        if (view.message && !other.message) {
          nodes.push({
            selector: view.message.selector,
            html: view.message.html,
            summary: `In ${name}, the page asks to turn the device: "${view.message.text}".`,
          });
        } else if (view.rotated && !other.rotated) {
          nodes.push({
            selector: view.rotated,
            html: `<${view.rotated.split(' > ').pop() ?? 'html'}>`,
            summary: `In ${name}, the page is rotated with a CSS transform, as if to force the other orientation.`,
          });
        } else if (other.textLength >= 200 && view.textLength < other.textLength * 0.2) {
          nodes.push({
            selector: 'html',
            html: '<html>',
            summary: `In ${name}, the page shows ${String(view.textLength)} characters of text, against ${String(other.textLength)} in the other orientation, as if its content were hidden.`,
          });
        }
      }
    }
    const found = makeIssue('orientation-locked', 'needs-review', nodes.slice(0, 1), inScope);
    if (found.length > 0 && nodes[0]?.summary.startsWith('In landscape')) await capture(found);
    if (portrait && landscape) {
      await page.setViewportSize(viewport);
      await settle(page);
      if (found.length > 0 && nodes[0]?.summary.startsWith('In portrait')) await capture(found);
    }
    return { issues: found, applied: portrait && landscape ? ['orientation-locked'] : [] };
  } finally {
    await page.setViewportSize(viewport).catch(() => undefined);
    await settle(page);
  }
}
