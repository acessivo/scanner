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

## Layout checks

After the keyboard walk, the scanner changes the page's size or text styles, checks, takes element screenshots in the changed layout, and puts the page back. Text that is cut off means an element that hides its overflow (or ends its text with an ellipsis) whose content is larger than it is; only text cut off in the changed layout and not at the normal size is reported. Visually hidden text a few pixels in size, and containers that scroll, are left out.

### reflow-scroll

Success criterion 1.4.10 (WCAG 2.1). On desktop, the window is set to 320 by 256 CSS pixels, which is what a 1280 by 1024 window shows at 400 percent zoom. If the page then scrolls sideways, the elements where the overflow starts are reported: the ones that reach past the right edge while their parent does not, outside any container that scrolls or clips, and not fixed in place.

This is reported as a failure, the one layout result that is certain, unless every such element may need two-dimensional layout (a data table, an image, a video, a canvas, a map, code), which WCAG allows to scroll; then it needs review.

### reflow-clipped

Success criterion 1.4.10 (WCAG 2.1). At 320 CSS pixels wide, text that is cut off.

### resize-text-clipped

Success criterion 1.4.4. On desktop, the window size in CSS pixels is halved, which is what browser zoom at 200 percent does, and text that is cut off is reported.

Limits: browsers can also enlarge text only, without zoom; that is not tested. Text that overlaps other text without being cut off is not found.

### text-spacing-clipped

Success criterion 1.4.12 (WCAG 2.1). On desktop, the text spacing of WCAG 1.4.12 is applied to the whole page with a style sheet that overrides the page's (line height 1.5 times the font size, letter spacing 0.12 times, word spacing 0.16 times, and 2 times the font size after paragraphs), and text that is cut off is reported.

Limits: text that overlaps other text without being cut off is not found.

### orientation-locked

Success criterion 1.3.4 (WCAG 2.1). On mobile, the phone is turned to landscape and back. Reported when one orientation shows a message asking to turn the device (in English, Portuguese, French, German, Italian or Spanish) that the other does not, rotates the page with a CSS transform, or shows less than a fifth of the text of the other.

Limits: the page sees the new viewport size and the `orientation` media query, but `screen.orientation` does not change, so pages that check it are not tested.
