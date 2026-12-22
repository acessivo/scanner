# Fixtures

## Site

`site/` is a small static site with known accessible and inaccessible pages. The tests serve it on a local port with `test/fixture-server.ts` and scan it.

Each known issue is marked in the page source with an HTML comment naming the axe-core rule and the WCAG success criteria it relates to. `expected.json` lists, for each page, the axe-core rules that must report a violation; any other violation on these pages is a regression in the fixtures or a change in a rule engine, and needs a reviewed update.

Pages:

- `index.html`: the home page, with no known issues.
- `accessibility.html`: a placeholder accessibility statement, with no known issues.
- `images.html`: images without text alternatives.
- `contrast.html`: text with insufficient contrast.
- `forms.html`: form fields without labels and an invalid autocomplete value.
- `links.html`: a link and a button without accessible names.
- `no-title-no-lang.html`: no page title and no page language.

To look at the site in a browser, run `npm run fixtures` and open the address it prints.
