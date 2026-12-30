# How pages are found

A scan starts from one or more start URLs. With a depth above 0 (the default is 3), the scanner finds more pages on the same site and scans a sample of them. With `--depth 0`, or with only a `--urls-file`, it scans exactly the URLs given.

## Steps

1. Read `robots.txt` for each start site (see "robots.txt" below).
2. Add the home page of each start site.
3. Read the sitemaps: the ones given with `--sitemap`, the ones `robots.txt` lists, or `/sitemap.xml`. Sitemap indexes and gzip files are followed, up to 10 sitemaps.
4. Follow links, level by level, up to `--depth` links from the start pages. Pages are fetched as plain HTTP requests, not in the browser, so this is fast. A page with no links but with scripts is opened in the browser and read again, for sites that build their links with scripts. At most twice `--max-pages` pages (at least 20, at most 1,000) are fetched to find links.
5. Choose the sample, at most `--max-pages` pages (default 25). The start pages are always scanned.
6. Scan the sample in the browser.

Requests during discovery and scanning start at least `--delay` seconds apart (default 1), and never more than `--concurrency` at a time.

## Which links are followed

- Links on the start sites only, unless `--include` names other sites.
- With `--include`, only matching URLs. With `--exclude`, never matching ones. Patterns use `*` for any characters: `/blog/*` matches paths on the start sites, and a full pattern such as `https://docs.example.com/*` matches whole URLs.
- Never links to files (PDF, office documents, images, media, archives), which are not web pages.
- Never links whose address looks like an action: log out, sign out, delete, remove, destroy, unsubscribe, add to cart. The scanner never submits forms either.
- Not links marked `rel="nofollow"`, nor the links of a page whose robots meta tag says `nofollow`.

Pages left out because of `robots.txt`, `--exclude`, action links, errors or redirects are listed in the report and in `scan.log`.

## The sample

The sample follows step 3 of [W3C WCAG-EM](https://www.w3.org/TR/WCAG-EM/#step3), in this order, until the page limit is reached:

1. The start pages, then the home page.
2. Common pages, found by words in their address or link text: the accessibility statement, contact, legal (privacy, terms, cookies), search and sign-in pages. A few common words in Portuguese, Spanish, French, German, Italian, Dutch and Polish are recognised too.
3. One page of each template. Pages two or more folders deep share the template of their folder (`/blog/a` and `/blog/b` are "URL pattern /blog/*", with numbers and identifiers as placeholders); top level pages are grouped by the landmarks and main elements they contain.
4. Pages linked from the navigation, the page header and the footer.
5. A random sample of the other pages. The seed is in the report and `scan.log`; `--seed` repeats it.

Each page in the report and in `results.json` lists every reason it was chosen.

## Seeing the sample before a scan

`acessivo-scanner pages` finds the pages and chooses the sample exactly as `scan` does, and lists them with their reasons, without scanning them. With the same options and seed, `scan` scans the same pages in the same order. It takes the discovery options of `scan`: `--max-pages` (the same default of 25 and cap of 500 unless `--allow-many-pages`), `--depth`, `--include`, `--exclude`, `--urls-file`, `--sitemap`, `--seed`, `--ignore-robots`, `--user-agent`, `--locale`, `--timeout`, `--concurrency`, `--delay` and `--browser-channel`.

```sh
acessivo-scanner pages https://example.com/ --max-pages 40 --out pages.txt
acessivo-scanner scan --urls-file pages.txt
```

The list is a URL file, so `scan --urls-file` reads it back and scans exactly those pages, with no links followed:

- A header of `#` comment lines: the start pages, the depth and page limit, includes and excludes, how `robots.txt` was treated, the sitemaps read, the seed, and the pages found, fetched, chosen and left out.
- Each page: `#` lines with the reasons it was chosen (for example `# contact page` or `# one page of the URL pattern /blog/* (12 pages found)`), then its URL on its own line.
- The pages left out (the first 200), each as a `#` line with the reason, then a `#` line with its URL. Remove the `# ` before a URL to add it back.

Edit the list as you like: remove pages, reorder them or add others. The list goes to standard output, or to a file with `--out <file>`. Progress and the closing summary (`25 pages chosen from 140 found.`) go to standard error, so standard output holds only the list. `--json` writes the pages with their reasons and the `discovery` object of `results.json` (templates, pages left out and why) instead.

Nothing is scanned and no output folder is written. As in a scan, the browser is started to read its own user agent, so the requests are the same as a scan's (with `--user-agent` it is not needed), and to read pages whose links are added by scripts; no page is audited. The exit code is 0 when at least one page is listed, 2 for invalid usage, and 3 when no page can be found, for example when `robots.txt` disallows every page or no start page can be read.

From a program, `discoverPages(options)` returns the same `pages` and `discovery`, from the same code `scan` uses:

```js
import { discoverPages } from '@acessivo/scanner';

const { pages, discovery } = await discoverPages({ urls: ['https://example.com/'], seed: 42 });
```

## robots.txt

The scanner follows `robots.txt` as [RFC 9309](https://www.rfc-editor.org/rfc/rfc9309) describes:

- It looks for a group for `AcessivoScanner`, and uses `*` when there is none. The product token stays `AcessivoScanner` even with `--user-agent`.
- The longest matching rule wins, and `Allow` wins a tie. `*` and `$` work in rules.
- A missing `robots.txt` (HTTP 4xx) allows everything. One that cannot be read (HTTP 5xx or no answer) disallows everything.
- A `Crawl-delay` longer than `--delay` is used instead, up to 30 seconds.

`robots.txt` applies to the start pages too. `--ignore-robots` turns it off, for sites you own or may test; it asks for confirmation, or takes `--yes`.

## Limits

- Discovery reads HTML as the server sends it. Links that appear only after scripts run are found only on pages that have no links at all without scripts. For such sites, give the pages with `--urls-file` or a sitemap.
- Templates are guessed from addresses and page structure. Two different layouts under one folder count as one template, and one layout spread over top level pages with different landmarks counts as several.
- Common pages are recognised by words, so a page named in another way is not recognised, and a page that only mentions a word (for example "accessible") can be.
- Only the first 5,000 pages found are considered, and only the first 200 pages left out are listed in the report (`scan.log` lists all of them).
