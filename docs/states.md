# States

A page can look and behave differently on a phone, in a dark colour scheme, with reduced motion or with forced colours (such as Windows contrast themes), and so can its accessibility problems: a menu button shown only on narrow screens may have no name, or text may lose its contrast in the dark colour scheme. So the scanner loads each page in more than one browser set-up, called a state, and runs the rule engine in each.

## The states

- `desktop`: always scanned. A common desktop window of 1366 by 768 CSS pixels with a screen of the same size (change it with `--viewport`), device scale factor 1, light colour scheme.
- `mobile`: on by default. An Android phone (Playwright's Pixel 7 device: a 412 by 839 CSS pixel viewport on a 412 by 915 screen, device scale factor 2.625, touch, a mobile user agent and matching client hints), so sites serve their real mobile layout, not a narrow desktop page. The user agent is the phone's, with the Chrome version of the browser that runs the scan and the scanner's name added.
- `dark`: the desktop window with the dark colour scheme (`prefers-color-scheme: dark`).
- `reduced-motion`: the desktop window with reduced motion (`prefers-reduced-motion: reduce`).
- `forced-colors`: the desktop window with forced colours (`forced-colors: active`).

Choose the extra states with `--states`, comma separated: `--states mobile,dark`, `--states all` for every state, or `--states none` for desktop only. In the library, use the `states` option, for example `states: ['mobile', 'dark']`; `states: []` scans desktop only.

Every state uses the same locale and time zone (see [the browser](browser.md)). Each state has its own browser context, with its own cookies and storage, for the whole scan: its first page meets the cookie banner and answers it, and later pages of the state keep that choice (see [cookie banners](consent.md)). Every state is one more load of each page, so a scan in three states makes three times as many requests and takes about three times as long. The delay between page loads (`--delay`) applies to every load.

## How results are reported

- An issue is reported once per page, with the states it was found in. When an element fails in several states, it is listed once, with the states it fails in; elements found in some states only say so.
- "Found in: every state scanned" means the issue showed in every state the page was scanned in.
- Each page has a result per state (scanned, or could not be scanned and why), with a full page screenshot for each. A page counts as scanned when at least one of its states was scanned.
- Element screenshots are taken in the first state the element was found in, so an element that fails in every state has one screenshot, taken on desktop.
- The "Method and environment" section of the reports, and `settings.states` in `results.json`, record how the browser was set up for each state.
- `--fail-on` counts every failure, whatever state it was found in.

## States from a browser

Results written by a tool that runs the checks in a person's own browser, such as the Acessivo Audit extension, have states named `in-browser` or `in-browser-menu-expanded` instead (see [using the scanner in a browser](core.md#results-of-checks-run-in-a-browser)). The scanner never scans in them, and `--states` does not accept them.

## Limits

- The emulated phone is Chromium with a phone's screen, touch and user agent; it is not Safari on iOS or a real device, and does not show differences that come from a different browser engine.
- Forced colours are emulated by Chromium. Results in forced colours mode mostly show what the rule engine finds when the colours are replaced; contrast results there need a manual check.
- States change what the page is given (screen size, preferences); they do not test interactions such as rotating the device or zooming, which are separate checks.
