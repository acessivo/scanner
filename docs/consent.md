# Cookie banners and pop-ups

Most sites in the United Kingdom and the European Union show a cookie banner or consent dialog to every new visitor. It is the first thing people meet, often the first thing keyboard and screen reader users get stuck on, and it covers part of every page until it is answered. So the scanner audits the banner once in each state, then answers it the way a visitor who declines would, and audits the rest of the site as that visitor sees it.

## How it works

1. Each state (desktop, mobile and the others, see [states](states.md)) has its own browser, with its own cookies, for the whole scan. Its first page meets the banner as a first-time visitor does; other pages of the same state wait until that page is done.
2. On the first page of each state, the scanner looks for a banner for up to 3 seconds after the page loads, since banners often appear a moment later.
3. It takes a screenshot of the page with the banner showing, runs the rule engine on the banner alone, and runs the banner checks below.
4. It deals with the banner as `--consent` says (see "Consent modes").
5. It audits and closes the pop-ups named with `--dismiss`, then audits the page itself.
6. On the other pages the choice is normally stored, so they are audited as a visitor who has already answered sees them. If the banner shows again, it is answered again without another audit.

Issues inside the banner are marked "Part of: cookie banner" in the reports (`component` in `results.json`) and are reported on the first page of each state only, so a banner shown on every page is reported once.

## How banners are found

- Known consent management platforms, by their banner elements: OneTrust, Cookiebot, Didomi, Usercentrics (versions 2 and 3, in a shadow root), InMobi Choice (formerly Quantcast Choice), TrustArc, CookieYes, Osano, Complianz, iubenda, Termly and Sourcepoint (in an iframe). The list, with the sources of each selector, is in `data/consent.json`.
- Otherwise by its look: a visible dialog, or a fixed or sticky element, whose text names cookies or consent (in English, Portuguese, Spanish, French, German, Italian or Dutch) and which holds buttons or links. Headers, navigation and footers are left out. Banners inside an iframe one level deep are found too.
- When the page has the IAB Transparency and Consent Framework API (`__tcfapi`), the report says so. That API has no standard way to answer the banner, so it is only a hint.

## Consent modes

- `reject` (the default): choose the most privacy-preserving answer ("Reject all", "Only necessary", "Decline", "Continue without accepting", or the same in the languages above). The scanner moves focus to that control and presses Enter, as a keyboard user would. If the banner stays open, it reports that (see `consent-keyboard-dismiss`), then tries a click, then the platform's own function where one is documented (for example `OneTrust.RejectAll()` or `Cookiebot.submitCustomConsent(false, false, false)`).
- `accept`: choose "Accept all" instead, for sites whose content (videos, maps, forms) loads only after consent. This gives consent on your behalf and loads trackers, so it asks for confirmation unless `--yes`. Labels such as "Accept only necessary" are never used to accept.
- `hide`: do not answer; remove the banner and its backdrop, and undo the usual side effects (scrolling locked, the rest of the page made inert or hidden from assistive technologies). The banner then comes back on every page and is hidden each time. Pages are checked with the banner removed, which only approximates what visitors get.
- `leave`: never touch the banner. It is audited once per state and left out of the page audits, so its issues are not repeated on every page.

When `reject` or `accept` finds no control, or the banner stays open whatever the scanner does, it hides the banner for that page and says why in the report. Give the control with `--consent-selector` when the scanner does not recognise it.

The scanner never answers a "consent or pay" banner, where declining means paying or subscribing: it hides such a banner instead. It recognises Sourcepoint's paid option, and any control whose label mentions a price or a subscription.

Whether the choices are fair (for example "Reject all" as easy to find as "Accept all") is a data protection question, not an accessibility one, and is not reported.

## Banner checks

These are the scanner's own checks, reported as "needs review": a person should confirm them.

### consent-keyboard-reach

Success criteria 2.1.1 Keyboard and 2.4.3 Focus Order. The scanner presses Tab up to 60 times from the start of the page and checks whether focus reaches the banner. The report gives the number of presses it took. A banner that focus never reaches cannot be answered by keyboard users.

### consent-keyboard-dismiss

Success criterion 2.1.1 Keyboard. The scanner focuses the banner's choice and presses Enter. When the banner stays open, keyboard users probably cannot answer it, often because the choice is not a real button.

### consent-dialog-role

Success criterion 4.1.2 Name, Role, Value. A banner that covers the page, or blocks it behind a backdrop, should be exposed as a dialog (role `dialog` or `alertdialog`, or a `dialog` element) with an accessible name, so screen reader users know it is there and must be answered.

### consent-background-hidden

Success criterion 4.1.2 Name, Role, Value. When a banner blocks the page, the content behind it should be hidden from assistive technologies, with `aria-modal="true"`, a modal `dialog` element or the `inert` attribute. Otherwise screen reader users can move behind the banner to content they cannot use.

## Other pop-ups

Newsletter, discount and survey pop-ups, chat invitations and "choose your country" dialogs are not answered automatically. They are audited like any other content wherever they appear. To close one, give its close control with `--dismiss` (repeat it for several): on the first page of each state the scanner audits the pop-up, then closes it with the keyboard first and a click if that fails; on later pages it closes it without another audit.

When a pop-up that was not closed covers at least half of the screen, or is a modal dialog that holds focus, while a page is audited, the page is marked "covered by a pop-up" in the reports, with the pop-up's name, the share of the screen it covers and a screenshot (`covered` in `results.json`). The page is still audited, with the pop-up showing, so read its results with that in mind; name the pop-up's close control with `--dismiss` to audit what is behind it. A cookie banner left in place with `--consent leave`, sticky headers, small widgets such as chat buttons, and fixed containers that hold the page itself (a `main` element, or most of the page's text) are not counted as pop-ups.

## Pages behind a gate

Age gates, paywalls and sign-in walls are never answered or bypassed. A page behind one is marked "behind a gate" with the reason and a screenshot, and is not audited, like a blocked page: it has no issues of its own and is left out of the pages scanned. Issues in a cookie banner audited on that page are still reported. When every page is blocked or behind a gate, the scan exits with code 3.

The scanner looks for:

- An age gate: a dialog, an overlay or a block covering a third of the screen, holding a button or field, with wording such as "Are you of legal drinking age?" or "Confirm your age".
- A paywall: a block holding a link, button or field with wording such as "Subscribe to continue reading" or "This article is for subscribers".
- A sign-in wall: a password field inside a pop-up covering a third of the screen or more; a page that answers HTTP status 401 (including an HTTP authentication prompt); or a page that sends the scanner to a sign-in page, such as `/account` redirecting to `/login`.

A sign-in page you ask for, or one the sample picks as the sign-in page, is not a gate: it is audited like any other page, including when the sample's sign-in page (for example `/account`) sends the scanner on to the real sign-in page. The phrases, in English, Portuguese, Spanish, French, German, Italian and Dutch, and the sign-in paths are in `data/gates.json`. Pages behind sign-in will be scannable with a saved browser state you provide, in a later version.

## Limits

- The banner is audited with its first layer showing; preference centres and second layers are not opened.
- Focus held inside a modal banner, focus going behind a banner, and banners at 320 CSS pixels or 200 percent zoom are checked by the keyboard walk, reflow and zoom checks, which are not yet part of the scanner.
- Platform selectors change from time to time. When a known platform is not recognised, the scanner still finds most banners by their look; please report it with the "wrong mapping or outdated data" issue template.
- Pop-ups and gates are looked for in the page itself, not inside iframes, and only with the wording in `data/gates.json`; a gate worded otherwise is audited as an ordinary page, and the screenshot shows it.
- A pop-up that appears only after the keyboard walk or on a later interaction is not seen, since the scanner does not yet walk the page with the keyboard.
