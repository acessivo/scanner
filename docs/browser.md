# The browser

An accessibility report is only useful if it describes the page people actually get. Sites often serve automated browsers something else: a reduced page, a bot challenge, a block page, or a different layout. So the scanner sets up its browser to look and behave like an ordinary visitor's, while still saying who it is in its user agent.

## How the browser is set up

- The full Chromium build that Playwright installs, in Chromium's new headless mode: the same rendering, fonts, media and web APIs as a visible Chrome window, not the separate headless shell build.
- `--browser-channel chrome` or `--browser-channel msedge` uses an installed Google Chrome or Microsoft Edge instead. They play proprietary audio and video formats that Chromium does not, so media players load as they do for visitors.
- `--headed` runs the browser in a visible window, for sites that still treat headless browsers differently. It needs a display; on a server without one, run the scanner under `xvfb-run`.
- User agent: the browser's own, with `HeadlessChrome` replaced by `Chrome`, then `AcessivoScanner/<version> (+https://github.com/acessivo/scanner)`, so site owners can recognise the scanner and allow or block it. The client hints the browser sends (the `Sec-CH-UA` headers and `navigator.userAgentData`) match it: the browser's real brand and version, and mobile only in the mobile state. `--user-agent` replaces the whole user agent in every state.
- Locale: `--locale` (default `en-GB`) sets `navigator.language`, `navigator.languages`, the `Accept-Language` header and the formatting of dates and numbers together, and the requests made to find pages send the same `Accept-Language`. The default does not follow the computer's own language, so scans give the same results on any machine. Sites that choose their content by language show what a visitor with that language gets.
- Time zone: `--timezone` (default the computer's own), an IANA name such as `Europe/Lisbon`.
- Screen and device: see [states](states.md). Desktop is a 1366 by 768 window; mobile is an Android phone.
- An ordinary first visit: cookies, storage, JavaScript and service workers on, images and fonts loaded, permission prompts (notifications, location, camera) left unanswered.

## Loading a page

1. Load the page and wait for the load event, then for the network to go quiet (at most 5 seconds, since some pages never do).
2. Check whether the page is blocked (see below).
3. On the first page of each state, audit and answer the cookie banner; on other pages, answer it again if it shows (see [cookie banners](consent.md)).
4. Scroll down one screen at a time to the end of the page (at most 40 screens, for endless lists), waiting for the page to render at each step, then back to the top, and wait for the network again. Lazily loaded images and sections are then in the page when it is checked. `--no-scroll` turns this off.
5. Wait `--wait` seconds (default 0.5) for scripts to finish.
6. Run the rule engine.

## Blocked pages

A page is marked blocked, and not audited, when:

- the server answers with HTTP status 403 (forbidden) or 429 (too many requests); or
- the page looks like a bot challenge: a title such as "Just a moment..." or "Verify you are human", or the challenge page elements of Cloudflare, DataDome, HUMAN (PerimeterX), Imperva or Akamai. Widgets that also protect ordinary forms, such as reCAPTCHA, hCaptcha and Cloudflare Turnstile, do not count.

A blocked page is kept in the reports with the reason and a screenshot of what the site showed, but has no issues and is left out of the counts. When every page is blocked, the scan exits with code 3. The scanner never tries to solve a challenge.

Pages behind an age gate, a paywall or a sign-in wall are handled the same way, marked "behind a gate"; see [cookie banners and pop-ups](consent.md#pages-behind-a-gate).

To scan a site that blocks the scanner, ask its owner to allow the `AcessivoScanner` user agent. For a site you own or are allowed to test, `--headed` or `--browser-channel chrome` sometimes helps, and `--stealth` is the last resort (see below).

## Optional plugins

Off by default, and only for sites you own or are allowed to test whose bot protection blocks the scanner, when allowing its user agent is not possible.

- `--stealth` loads [playwright-extra](https://github.com/berstend/puppeteer-extra/tree/master/packages/playwright-extra) with [puppeteer-extra-plugin-stealth](https://github.com/berstend/puppeteer-extra/tree/master/packages/puppeteer-extra-plugin-stealth), which removes the remaining signs of automation, such as `navigator.webdriver`, missing browser plugins and the WebGL vendor. The scanner leaves out the plugin's user agent and language changes (`user-agent-override` and `navigator.languages`): it keeps its own user agent, with `AcessivoScanner` in it, its matching client hints, and the `--locale` languages.
- `--browser-plugin <name>` (repeatable) loads another playwright-extra plugin by its npm package name, with its default settings. Plugins that solve CAPTCHAs or challenges, such as `@extra/recaptcha`, are refused: the scanner never solves them.
- Both ask for confirmation unless `--yes`. They keep `robots.txt`, the page limit, the delay between pages and every other rule in [responsible use](../RESPONSIBLE_USE.md).
- The packages are optional and not installed with the scanner. When one is missing, the scanner stops and prints the `npm install` command to run, for example `npm install playwright-extra puppeteer-extra-plugin-stealth`.
- playwright-extra changes Playwright's internals and has not been updated for a while, so the scanner accepts only the versions tested with its Playwright version (playwright-extra 4.3.x from 4.3.6, puppeteer-extra-plugin-stealth 2.11.x from 2.11.2) and stops with a clear message otherwise, rather than scanning with a half-working browser. The test suite runs them on every change.
- In the library, `launch: () => Promise<Browser>` starts the browser instead of the scanner: a remote browser, or your own playwright-extra set-up. It cannot be combined with `browserChannel`, `headed`, `stealth` or `browserPlugins`.

## What the reports record

The "Method and environment" section of the reports and `results.json` record the browser and its version, the channel, headless or headed, the user agent of each state, the locale, the time zone, the window and screen of each state, whether pages were scrolled, and the plugins loaded with their versions (or that a custom launcher was used), so a scan can be repeated with the same set-up.
