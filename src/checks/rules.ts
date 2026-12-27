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
