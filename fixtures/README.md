# Fixtures

## Site

`site/` is a small static site with known accessible and inaccessible pages. The tests serve it on a local port with `test/fixture-server.ts` and scan it.

Each known issue is marked in the page source with an HTML comment naming the axe-core rule and the WCAG success criteria it relates to. `expected.json` lists, for each page, the axe-core rules that must report a violation in any of the states the tests scan (desktop, mobile and dark); any other violation on these pages is a regression in the fixtures or a change in a rule engine, and needs a reviewed update.

Pages:

- `index.html`: the home page, with no known issues.
- `accessibility.html`: a placeholder accessibility statement, with no known issues.
- `images.html`: images without text alternatives.
- `contrast.html`: text with insufficient contrast.
- `forms.html`: form fields without labels and an invalid autocomplete value.
- `links.html`: a link and a button without accessible names.
- `no-title-no-lang.html`: no page title and no page language.
- `fidelity.html`: not linked. Writes what the browser tells the page (headless or not, client hint brands, mobile, language, time zone, screen size) into its title.
- `lazy.html`: not linked. An image without a text alternative that a script adds only when its section is scrolled into view.
- `blocked/challenge.html`: not linked, and left out of `expected.json`. Looks like a bot challenge page ("Just a moment..."); the scanner must mark it blocked.
- The fixture server also answers `/blocked` with HTTP 403, and `/echo/headers` with a page whose title shows the request headers.
- `consent/`: not linked, and left out of `expected.json`. Cookie banners for the consent tests (`test/consent.test.ts`): OneTrust and Cookiebot look-alikes, a custom modal banner, a banner that cannot be answered with the keyboard, a banner in an iframe, a "consent or pay" banner, a newsletter pop-up, and `after.html`, which shows the stored choice in its title.
- `markers/`: not linked, and left out of `expected.json`. Pages for the "covered by a pop-up" and "behind a gate" markers (`test/markers.test.ts`): a newsletter pop-up covering most of the screen, a small modal dialog, an age gate, a paywall, a sign-in wall, a sign-in page, and `plain.html`, which has a sticky header, a chat button and a fixed container holding the page, none of which is a pop-up. The fixture server also answers `/markers/members` with an HTTP authentication prompt (401), `/markers/expired` with a plain 401, and redirects `/markers/orders` and `/markers/account` to the sign-in page.
- `sitewide/`: not linked, and left out of `expected.json`. Three pages for site-wide grouping and comparing scans (`test/sitewide.test.ts`), each with the same logo image without a text alternative in its header; `one.html` also has a link without text and `two.html` a button without a name.
- `manual/`: not linked, and left out of `expected.json`. `manual/statement.html` is an accessibility statement in the GOV.UK sample format, reviewed in 2024, for the statement checks. `manual/inventory.html` has one of each thing the page inventory lists (images, a video with captions, headings, landmarks, links with the same text to different places, documents, a form, a disclosure button, a status region, time limit wording, tooltips, a draggable element, a data table and a passage in Portuguese), for `test/manual.test.ts`.
- `states.html`: not linked from other pages. An image without a text alternative in every state, a button without a name shown only in the mobile state, and text with too little contrast only in the dark colour scheme.

To look at the site in a browser, run `npm run fixtures` and open the address it prints.
