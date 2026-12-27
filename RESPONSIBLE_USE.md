# Responsible use

Acessivo Scanner does not ask you to prove that you own or manage the sites you scan. That makes you responsible for what you scan and how.

## Before you scan

- Scan sites you own or manage, sites you have permission to test, or public pages in a way their owners would reasonably accept.
- Check the site's terms of use. Some sites do not allow automated access.
- Prefer a staging or local copy of the site when you have one.

## What the tool does to keep scans polite

- It respects `robots.txt` by default, including `Crawl-delay`. `--ignore-robots` asks for confirmation first.
- It uses low concurrency, a delay between requests and a page limit (25 by default; more than 500 needs an extra option).
- It sends a clear user agent that names the tool and links to this repository, so site owners can see what is visiting them.
- It does not submit forms, sign in, or follow links that look like they change data (log out, delete, unsubscribe).
- The only controls it activates are the cookie banner choice (rejecting by default; accepting only with `--consent accept`, which asks for confirmation) and the pop-up close controls you name with `--dismiss`. It never answers a "consent or pay" banner, an age gate, a paywall or a sign-in wall.

- It stays identifiable. `--stealth` and `--browser-plugin`, which hide signs of automation for sites whose bot protection blocks the scanner, ask for confirmation, keep the `AcessivoScanner` user agent and every limit above, and are recorded in the report. It refuses plugins that solve CAPTCHAs, and never solves a bot challenge.

Do not change these defaults to scan a site you do not manage in a way that could slow it down or affect its users.

## Pages behind sign-in

Scan pages behind sign-in only with an account you are entitled to use. The tool never fills in sign-in forms itself. Storage state files contain session cookies: keep them out of version control and delete them when you are done.

## Results

Reports describe issues found by automation, not a legal finding. Do not present them as proof that a site breaks the law or does not conform to a standard.
