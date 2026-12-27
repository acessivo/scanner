// The keyboard walk (SCANNER.md section 6): presses Tab through the page,
// records the focus order, and checks traps, focus visibility, focus on
// hidden elements and focus covered by fixed or sticky content.

import type { Page } from 'playwright';

import { runInPage } from '../browser/consent-page.js';
import { pageScreenshot } from '../browser/evidence.js';
import type { PageIssue } from '../engines/axe.js';
import type { FocusOrder } from '../model/types.js';
import {
  FOCUS_SHEET,
  FOCUS_SHEET_REMOVE,
  KEY_PREPARE,
  KEY_STEP,
  POINTER_ONLY,
} from './keyboard-page.js';
import { ownIssue, ownRule } from './rules.js';

/** Most focus stops recorded on a page. */
export const MAX_FOCUS_STOPS = 150;
/** Presses of Tab that leave focus inside one iframe before the walk stops. */
const MAX_FRAME_PRESSES = 100;
/** Elements that look clickable but cannot take focus, reported per page. */
const MAX_POINTER_ONLY = 20;

/** The rules of the keyboard walk. */
export const KEYBOARD_RULES = [
  'keyboard-trap',
  'focus-not-visible',
  'focus-hidden-element',
  'focus-obscured',
  'pointer-only',
] as const;

interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Step =
  | { kind: 'none' }
  | {
      kind: 'frame';
      id: number;
      selector: string;
      html: string;
      name: string;
      rect: Rect;
      excluded: boolean;
    }
  | {
      kind: 'element';
      id: number;
      selector: string;
      html: string;
      name: string;
      tag: string;
      rect: Rect;
      hidden: boolean;
      /** null when the element was added after the walk started, so there is nothing to compare. */
      indicator: boolean | null;
      obscuredBy: { selector: string; label: string } | null;
      dialog: boolean;
      excluded: boolean;
      tabindex: number;
    };

type Stop = Exclude<Step, { kind: 'none' }>;

export interface KeyboardOptions {
  /** Selectors of parts left out of the checks, such as a cookie banner left showing. */
  exclude: string[];
  /** Whether a success criterion is in the scope of the scan. */
  inScope: (criterion: string) => boolean;
  /** Where to write the focus order screenshot; absent for no screenshot. */
  screenshot?: { outDir: string; name: string };
  maxStops?: number;
}

export interface KeyboardResult {
  issues: PageIssue[];
  applied: string[];
  focusOrder: FocusOrder;
}

const stepLabel = (s: Stop): string => s.name || (s.kind === 'frame' ? 'iframe' : s.tag);

/** Walks the page with the Tab key and checks what focus does. */
export async function keyboardWalk(page: Page, options: KeyboardOptions): Promise<KeyboardResult> {
  const frame = page.mainFrame();
  const maxStops = options.maxStops ?? MAX_FOCUS_STOPS;
  await runInPage<number>(frame, KEY_PREPARE);
  const stops: Stop[] = [];
  const seen = new Map<number, number>();
  let complete = false;
  let note: string | undefined;
  let trap: { stops: Stop[]; kind: 'stuck' | 'loop' } | undefined;
  let lastId: number | undefined;
  let repeats = 0;
  let frameRepeats = 0;
  let empty = 0;
  for (let press = 0; press < maxStops * 3; press++) {
    await page.keyboard.press('Tab');
    const step = await runInPage<Step>(frame, KEY_STEP, { exclude: options.exclude });
    if (step.kind === 'none') {
      // Focus left the page for the browser's own controls: the walk went round.
      if (stops.length > 0) {
        complete = true;
        break;
      }
      if (++empty >= 2) {
        complete = true;
        break;
      }
      continue;
    }
    if (step.id === lastId) {
      if (step.kind === 'frame') {
        // Focus moves inside the iframe, which the walk cannot see.
        if (++frameRepeats >= MAX_FRAME_PRESSES) {
          note = `The walk stopped inside an iframe (${step.selector}) after ${String(MAX_FRAME_PRESSES)} presses of Tab.`;
          break;
        }
        continue;
      }
      if (++repeats >= 2) {
        trap = { stops: [step], kind: 'stuck' };
        break;
      }
      continue;
    }
    repeats = 0;
    frameRepeats = 0;
    lastId = step.id;
    const before = seen.get(step.id);
    if (before !== undefined) {
      if (before === 0) complete = true;
      else trap = { stops: stops.slice(before), kind: 'loop' };
      break;
    }
    seen.set(step.id, stops.length);
    stops.push(step);
    if (stops.length >= maxStops) {
      note = `The walk stopped after ${String(maxStops)} focus stops.`;
      break;
    }
  }

  const rules = KEYBOARD_RULES.filter((id) => ownRule(id)?.criteria.some(options.inScope));
  const issue = (
    id: (typeof KEYBOARD_RULES)[number],
    nodes: { selector: string; html: string; summary: string }[],
  ): PageIssue[] => {
    if (!rules.includes(id) || nodes.length === 0) return [];
    const i = ownIssue(id, 'needs-review', nodes);
    return [{ ...i, criteria: i.criteria.filter(options.inScope) }];
  };
  const checked = stops.filter((s): s is Extract<Stop, { kind: 'element' }> => {
    return s.kind === 'element' && !s.excluded;
  });
  const issues: PageIssue[] = [];
  if (trap && !trap.stops.every((s) => s.excluded)) {
    const inDialog = trap.stops.every((s) => s.kind === 'element' && s.dialog);
    issues.push(
      ...issue(
        'keyboard-trap',
        trap.stops.slice(0, 10).map((s) => ({
          selector: s.selector,
          html: s.html,
          summary:
            trap.kind === 'stuck'
              ? 'Pressing Tab three times left focus on this element.'
              : `Pressing Tab moved focus round ${String(trap.stops.length)} elements without reaching the rest of the page${inDialog ? ', inside a modal dialog. That is expected while the dialog is open: check that it can be closed with the keyboard' : ''}.`,
        })),
      ),
    );
  }
  issues.push(
    ...issue(
      'focus-hidden-element',
      checked
        .filter((s) => s.hidden)
        .map((s) => ({
          selector: s.selector,
          html: s.html,
          summary:
            'Focus moved to this element, but it cannot be seen: it has no size, is off screen, transparent or hidden.',
        })),
    ),
    ...issue(
      'focus-not-visible',
      checked
        .filter((s) => !s.hidden && s.indicator === false)
        .map((s) => ({
          selector: s.selector,
          html: s.html,
          summary:
            'With focus, this element, its parent and its first descendants look the same as without focus: no outline, shadow, border, colour or underline change was found.',
        })),
    ),
    ...issue(
      'focus-obscured',
      checked
        .filter((s) => !s.hidden && s.obscuredBy !== null)
        .map((s) => ({
          selector: s.selector,
          html: s.html,
          summary: `With focus, this element was entirely covered by fixed or sticky content: ${s.obscuredBy?.label ? `"${s.obscuredBy.label}" ` : ''}(${s.obscuredBy?.selector ?? ''}).`,
        })),
    ),
  );
  const pointer = await runInPage<{ selector: string; html: string; name: string }[]>(
    frame,
    POINTER_ONLY,
    { max: MAX_POINTER_ONLY },
  ).catch(() => []);
  issues.push(
    ...issue(
      'pointer-only',
      pointer
        .filter((p) => !options.exclude.some((e) => p.selector.startsWith(e)))
        .map((p) => ({
          selector: p.selector,
          html: p.html,
          summary:
            'This element shows a pointer cursor, as if it can be clicked, but neither it nor anything inside or around it can take keyboard focus.',
        })),
    ),
  );

  let screenshot: string | undefined;
  if (options.screenshot && stops.length > 0) {
    try {
      await runInPage(frame, FOCUS_SHEET, { stops: stops.map((s) => s.rect) });
      screenshot = await pageScreenshot(page, options.screenshot.outDir, options.screenshot.name);
    } catch {
      screenshot = undefined;
    }
  }
  await runInPage(frame, FOCUS_SHEET_REMOVE).catch(() => undefined);

  return {
    issues,
    applied: rules.filter((r) => r === 'pointer-only' || stops.length > 0),
    focusOrder: {
      stops: stops.length,
      complete: complete && !trap,
      ...(note ? { note } : {}),
      ...(trap ? { trapped: true } : {}),
      ...(screenshot ? { screenshot } : {}),
      sequence: stops.map((s) => ({
        selector: s.selector,
        label: stepLabel(s),
        ...(s.excluded ? { excluded: true } : {}),
      })),
    },
  };
}
