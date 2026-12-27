# The scanner's own checks

Rule engines test a page's code. Some success criteria can only be tested by using the page: pressing keys, resizing it, waiting. The scanner's own checks do that, as heuristics. They are reported under the engine `acessivo-scanner`, as "needs review" unless the result is certain, with the evidence to judge them. A check whose success criteria are all outside the scope of the scan (for example 2.4.11, new in WCAG 2.2, in a WCAG 2.1 scan) does not run.

## Keyboard walk

On desktop, after the rule engines, the scanner presses Tab through the page, as a keyboard user would, up to 150 focus stops, and records the focus order. It only presses Tab: it never presses Enter or Space, so nothing is activated.

Each page's desktop result has the focus order (`focusOrder` in `results.json`): the number of stops, whether focus went through the whole page and back to the start, and each stop with its selector and name. A full page screenshot shows every stop outlined and numbered (`evidence/page-01-desktop-focus-order.png`), for judging whether the order is logical (2.4.3), which automation cannot do.

Before the walk, the scanner records how every element that can take focus looks without focus, so it can compare without moving focus away and back.

With a cookie banner left showing (`--consent leave`), the banner's focus stops are marked in the sequence and left out of the checks below.

### keyboard-trap

Success criterion 2.1.2. Reported when pressing Tab three times leaves focus on the same element, or when focus goes round a few elements without reaching the rest of the page. Focus held inside a modal dialog is expected while the dialog is open; the message then says to check that the dialog can be closed with the keyboard.

Limits: the walk presses Tab only, so it does not find traps that only Shift+Tab, arrow keys or Escape show. Focus inside an iframe is followed for 100 presses at most.

### focus-not-visible

Success criterion 2.4.7. Reported when an element looks the same with focus as without: no change to the outline, box shadow, border, background, text colour, underline, transform, opacity or filter, on the element, its `::before` and `::after`, its parent or its first ten descendants.

Limits: an indicator drawn further away (for example by a script on another element) is not seen, so check each one. The check does not judge whether a visible indicator has enough contrast or size (2.4.13, level AAA).

### focus-hidden-element

Success criteria 2.4.7 and 2.4.3. Reported when focus moves to an element that cannot be seen while it has focus: no size, off screen, fully transparent or hidden. Common causes are links in a closed menu or a carousel slide out of view. Skip links that show when they have focus are not reported.

### focus-obscured

Success criterion 2.4.11 (WCAG 2.2). Reported when, with an element focused (and scrolled into view by the browser), nine points across it are all covered by fixed or sticky content, such as a header, a cookie bar or a chat button. Partly covered elements (2.4.12, level AAA) are not reported.

### pointer-only

Success criterion 2.1.1. Reported for visible elements that show a pointer cursor, cannot take keyboard focus and hold nothing that can, such as a `div` with a click handler. At most 20 per page, the outermost of each.

Limits: a pointer cursor is only a hint. Some of these elements do nothing, and controls with the default cursor are not found.
