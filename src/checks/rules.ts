import type { PageIssue } from '../engines/axe.js';
import type { Impact, Outcome } from '../model/types.js';
import { redactHtml } from '../model/redact.js';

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
  {
    id: 'reflow-scroll',
    criteria: ['1.4.10'],
    impact: 'serious',
    help: 'Content must reflow at 320 CSS pixels wide without scrolling sideways',
    description:
      'Sets the window to 320 by 256 CSS pixels (1280 by 1024 at 400 percent zoom) and checks whether the page scrolls sideways, naming the elements where the overflow starts. A failure, unless every such element may need two-dimensional layout (tables, images, code), which needs review.',
    helpUrl: `${DOCS}/checks.md#reflow-scroll`,
  },
  {
    id: 'reflow-clipped',
    criteria: ['1.4.10'],
    impact: 'serious',
    help: 'Check that no text is cut off at 320 CSS pixels wide',
    description:
      'At 320 CSS pixels wide, reports elements whose text is larger than the element and hidden, which were not cut off at the desktop size.',
    helpUrl: `${DOCS}/checks.md#reflow-clipped`,
  },
  {
    id: 'resize-text-clipped',
    criteria: ['1.4.4'],
    impact: 'serious',
    help: 'Check that no text is cut off at 200 percent zoom',
    description:
      'Halves the window size in CSS pixels, as browser zoom at 200 percent does, and reports elements whose text becomes cut off.',
    helpUrl: `${DOCS}/checks.md#resize-text-clipped`,
  },
  {
    id: 'text-spacing-clipped',
    criteria: ['1.4.12'],
    impact: 'serious',
    help: 'Check that no text is cut off with increased text spacing',
    description:
      'Applies the WCAG 1.4.12 text spacing (line height 1.5, letter spacing 0.12em, word spacing 0.16em, paragraph spacing 2em) and reports elements whose text becomes cut off.',
    helpUrl: `${DOCS}/checks.md#text-spacing-clipped`,
  },
  {
    id: 'orientation-locked',
    criteria: ['1.3.4'],
    impact: 'serious',
    help: 'Check that the page works in both portrait and landscape',
    description:
      'Turns the phone to landscape and back, and reports a message asking to rotate the device, a page rotated with a transform, or most of the text disappearing in one orientation.',
    helpUrl: `${DOCS}/checks.md#orientation-locked`,
  },
  {
    id: 'autoplay-audio',
    criteria: ['1.4.2'],
    impact: 'serious',
    help: 'Check that sound that plays on its own can be paused or turned down',
    description:
      'After the page loads, reports audio and video playing with sound for more than three seconds without anyone starting it.',
    helpUrl: `${DOCS}/checks.md#autoplay-audio`,
  },
  {
    id: 'moving-content',
    criteria: ['2.2.2'],
    impact: 'serious',
    help: 'Check that moving content can be paused, stopped or hidden',
    description:
      'After the page loads, reports videos playing, marquees, endless animations or animations longer than five seconds, and carousels whose slides change on their own.',
    helpUrl: `${DOCS}/checks.md#moving-content`,
  },
  {
    id: 'skip-link-target',
    criteria: ['2.4.1'],
    impact: 'moderate',
    help: 'Check that the skip link leads somewhere on the page',
    description:
      'Reports in-page links among the first five focusable elements whose target does not exist on the page.',
    helpUrl: `${DOCS}/checks.md#skip-link-target`,
  },
  {
    id: 'page-title-generic',
    criteria: ['2.4.2'],
    impact: 'moderate',
    help: 'Check that the page title describes the page',
    description:
      'Reports titles that fit any page, such as "Home" or "Untitled", and the default titles of editors and frameworks, such as "React App".',
    helpUrl: `${DOCS}/checks.md#page-title-generic`,
  },
  {
    id: 'page-title-duplicate',
    criteria: ['2.4.2'],
    impact: 'moderate',
    help: 'Check that pages with different content have different titles',
    description: 'Reports pages of the sample that share the same title.',
    helpUrl: `${DOCS}/checks.md#page-title-duplicate`,
  },
  {
    id: 'consistent-navigation',
    criteria: ['3.2.3'],
    impact: 'moderate',
    help: 'Check that repeated navigation keeps the same order on every page',
    description:
      'Compares each navigation landmark with the same navigation on the first page of the sample, and reports links they share in a different order.',
    helpUrl: `${DOCS}/checks.md#consistent-navigation`,
  },
  {
    id: 'consistent-identification',
    criteria: ['3.2.4'],
    impact: 'moderate',
    help: 'Check that the same link has the same name on every page',
    description:
      'Compares links in the header, navigation and footer across the sample, and reports a link to the same address named differently from most pages.',
    helpUrl: `${DOCS}/checks.md#consistent-identification`,
  },
  {
    id: 'page-language-mismatch',
    criteria: ['3.1.1'],
    impact: 'serious',
    help: 'Check that the page language is the language of its text',
    description:
      'Compares the language in the lang attribute of the page with the language its main text looks like, for English, Portuguese, Spanish, French, German, Italian and Dutch.',
    helpUrl: `${DOCS}/checks.md#page-language-mismatch`,
  },
  {
    id: 'language-of-parts',
    criteria: ['3.1.2'],
    impact: 'moderate',
    help: 'Check that passages in another language are marked with their language',
    description:
      'Reports passages of 20 words or more whose text looks like another language than the one that applies to them, for English, Portuguese, Spanish, French, German, Italian and Dutch.',
    helpUrl: `${DOCS}/checks.md#language-of-parts`,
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
    nodes: nodes.map((n) => ({ ...n, html: redactHtml(n.html) })),
  };
}
