import type { PageIssue } from '../engines/axe.js';
import type { Impact, Outcome } from '../model/types.js';

/** The engine name of the scanner's own checks (SCANNER.md section 6). */
export const OWN_ENGINE = 'acessivo-scanner';

const DOCS = 'https://github.com/acessivo/scanner/blob/main/docs';

export interface OwnRule {
  id: string;
  criteria: string[];
  impact: Impact;
  /** What is wrong or what to check, as a short heading. */
  help: string;
  /** What the check looks at. */
  description: string;
  helpUrl: string;
}

/** The scanner's own checks. They report "needs review" unless the result is certain. */
export const OWN_RULES: readonly OwnRule[] = [
  {
    id: 'consent-keyboard-reach',
    criteria: ['2.1.1', '2.4.3'],
    impact: 'serious',
    help: 'Check that the cookie banner can be reached with the keyboard',
    description:
      'Presses Tab from the start of the page and checks whether focus reaches the cookie banner.',
    helpUrl: `${DOCS}/consent.md#consent-keyboard-reach`,
  },
  {
    id: 'consent-keyboard-dismiss',
    criteria: ['2.1.1'],
    impact: 'serious',
    help: 'Check that the cookie banner can be answered with the keyboard',
    description:
      'Moves focus to the banner choice and presses Enter, as a keyboard user would, and checks that the banner closes.',
    helpUrl: `${DOCS}/consent.md#consent-keyboard-dismiss`,
  },
  {
    id: 'consent-dialog-role',
    criteria: ['4.1.2'],
    impact: 'serious',
    help: 'Check that a cookie banner covering the page is a dialog with a name',
    description:
      'A banner that covers the page or blocks it behind a backdrop should be exposed as a dialog (role dialog or alertdialog, or a dialog element) with an accessible name.',
    helpUrl: `${DOCS}/consent.md#consent-dialog-role`,
  },
  {
    id: 'consent-background-hidden',
    criteria: ['4.1.2'],
    impact: 'moderate',
    help: 'Check that the page behind a modal cookie banner is hidden from assistive technologies',
    description:
      'When a banner blocks the page, the content behind it should be hidden from assistive technologies, with aria-modal, a modal dialog element or the inert attribute.',
    helpUrl: `${DOCS}/consent.md#consent-background-hidden`,
  },
  {
    id: 'keyboard-trap',
    criteria: ['2.1.2'],
    impact: 'critical',
    help: 'Check that keyboard focus can move away from this part of the page',
    description:
      'Presses Tab through the page and reports focus that stops moving, or that goes round a few elements without reaching the rest of the page.',
    helpUrl: `${DOCS}/checks.md#keyboard-trap`,
  },
  {
    id: 'focus-not-visible',
    criteria: ['2.4.7'],
    impact: 'serious',
    help: 'Check that keyboard focus is visible on this element',
    description:
      'Compares how each element in the focus order looks with and without focus (outline, shadow, border, colours, underline), on the element, its parent and its first descendants.',
    helpUrl: `${DOCS}/checks.md#focus-not-visible`,
  },
  {
    id: 'focus-hidden-element',
    criteria: ['2.4.7', '2.4.3'],
    impact: 'serious',
    help: 'Check why keyboard focus moves to an element that cannot be seen',
    description:
      'Reports elements in the focus order that have no size, are off screen, transparent or hidden when they have focus, such as links of a closed menu.',
    helpUrl: `${DOCS}/checks.md#focus-hidden-element`,
  },
  {
    id: 'focus-obscured',
    criteria: ['2.4.11'],
    impact: 'serious',
    help: 'Check that the focused element is not hidden by fixed or sticky content',
    description:
      'With each element in the focus order focused, checks whether fixed or sticky content, such as a header, footer or chat button, covers all of it.',
    helpUrl: `${DOCS}/checks.md#focus-obscured`,
  },
  {
    id: 'pointer-only',
    criteria: ['2.1.1'],
    impact: 'serious',
    help: 'Check that this clickable-looking element works with the keyboard',
    description:
      'Reports elements with a pointer cursor that cannot take keyboard focus and hold nothing that can, which often means a control made for the mouse only.',
    helpUrl: `${DOCS}/checks.md#pointer-only`,
  },
];

export function ownRule(id: string): OwnRule | undefined {
  return OWN_RULES.find((r) => r.id === id);
}

/** An issue from one of the scanner's own checks. */
export function ownIssue(
  id: string,
  outcome: Outcome,
  nodes: { selector: string; html: string; summary: string }[],
): PageIssue {
  const rule = ownRule(id);
  if (!rule) throw new Error(`Unknown check: ${id}`);
  return {
    engine: OWN_ENGINE,
    ruleId: rule.id,
    outcome,
    impact: rule.impact,
    criteria: [...rule.criteria],
    bestPractice: false,
    description: rule.description,
    help: rule.help,
    helpUrl: rule.helpUrl,
    nodes,
  };
}
