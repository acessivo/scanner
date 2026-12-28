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

## Page checks

On desktop, after the layout checks.

### autoplay-audio

Success criterion 1.4.2. Reported for audio and video that play with sound, or are set to play on their own (`autoplay`) without being muted, for more than three seconds or in a loop. Browsers often block sound that starts without a click, as Chromium did during the scan; the media is still reported, since browsers that allow it will play it. The message says whether the media shows the browser's controls.

### moving-content

Success criterion 2.2.2. Reported, after the page loads, for videos playing for more than five seconds or in a loop, marquees, endless animations and animations longer than five seconds (CSS animations and transitions and the Web Animations API), and carousels whose slides change on their own. Carousels are found by their role description or class name (carousel, slider, swiper, slick, slideshow) and watched for up to three seconds, only on pages that have one. The message says whether a pause or stop button was found near a carousel.

Limits: animated GIFs, canvas and video drawn by scripts, and content that only starts moving later are not found. Loading spinners are reported too; they are exempt when they are the only content, which needs judging.

### skip-link-target

Success criterion 2.4.1. Reported for in-page links among the first five focusable elements of the page whose target does not exist, so the link skips nothing.

### page-title-generic

Success criterion 2.4.2. Reported for titles that fit any page, such as "Home", "Welcome" or "Untitled", and the default titles of editors and frameworks, such as "React App" or "Vite App". An empty or missing title is reported by axe-core's `document-title`.

### page-language-mismatch

Success criterion 3.1.1. Reported when the main text of the page looks like another language than the one in the `lang` attribute of the page.

### language-of-parts

Success criterion 3.1.2. Reported for passages of 20 words or more (paragraphs, list items, quotes, table cells, captions and headings) that look like another language than the one that applies to them, from the nearest `lang` attribute.

Languages are recognised from their most common short words, chosen to be rare in the other languages. Only English, Portuguese, Spanish, French, German, Italian and Dutch are recognised, and only when one language clearly leads, so short or mixed passages, names and lists are not judged.

## Site checks

After every page, the scanner compares what the pages scanned on desktop share. These issues are placed on the pages they concern, and grouped as site-wide when the same element is reported on several pages.

### page-title-duplicate

Success criterion 2.4.2. Reported for pages of the sample that share a title (ignoring case and spaces). Pages that ended at the same address after redirects count as one page. The duplicates are grouped into one site-wide issue that lists the pages.

### consistent-navigation

Success criterion 3.2.3. Each navigation landmark is compared with the same navigation on the first page of the sample that has it: the one with the same accessible name, or with no name at the same position, sharing at least half of its links. Reported when the links both have are in a different order. Links that only one of them has do not count, since WCAG allows adding and removing links.

### consistent-identification

Success criterion 3.2.4. Links in the header, navigation and footer are compared across the sample by address. Reported when a link to an address is named differently from the name most pages give it (at least two pages).

Limits: links in the main content, buttons and icons are not compared, and two names can mean the same thing; check each one.

## Accessibility statement

Not a WCAG check, so it is not reported as an issue. On desktop, a page whose title, main heading or address names an accessibility statement (in English, Portuguese, Spanish, French, German, Italian or Dutch) is read, and the scanner looks for the wording of the items the GOV.UK sample statement and the EU model statement (Implementing Decision (EU) 2018/1523) ask for: the compliance status, the standard and WCAG version named, non-accessible content, disproportionate burden, content out of scope, the dates of preparation and last review, the assessment method, feedback and contact details, and the enforcement procedure. Links to a statement are looked for in the link list of every scanned page, to say whether the home page and the other pages link to it.

The results are in `statement` in `results.json` for every scan. With a profile whose standards ask for a statement (`uk-public-sector` and `eu-public-sector`), the "Standards and laws" section of the reports shows them with notes on what is missing or out of date (a review more than a year before the scan, or WCAG 2.1 named where the UK asks for 2.2), next to each statement requirement, and in `manual/standards.md`.

Limits: wording found is not a pass, since the scanner does not judge what the statement says; and wording missing may be phrased differently. The statement is checked only when it is in the sample: the sample includes the page linked as an accessibility statement when it can, and a statement that is linked but not sampled is reported as such. Dates are read in the usual formats of the seven languages, day first when unclear. The words are in `data/statements.json`.
