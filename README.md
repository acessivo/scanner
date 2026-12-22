# Acessivo Scanner

A command line tool and Node.js library that scans websites for accessibility issues against WCAG 2.2, 2.1 and 2.0, and maps the results to EN 301 549, the European Accessibility Act, the Web Accessibility Directive, the UK Public Sector Bodies Accessibility Regulations, the Equality Act 2010, Section 508 and the ADA. Each scan writes an automated audit report (HTML, Markdown, JSON, CSV and SARIF) and manual audit guidelines to a folder.

Status: in development. There is no release yet, and nothing here is ready to use.

## What automated testing can and cannot find

Automated tools find only part of the accessibility issues on a page. A scan with this tool never shows that a site conforms to WCAG or complies with any standard or law: every report lists what automation found, what needs a person to review, and what automation did not test at all. Use the manual audit guidelines it writes to cover the rest. Nothing in the reports is legal advice.

## Responsible use

You can scan any site without an account or proof that you own it, so you are responsible for what you scan. Read [RESPONSIBLE_USE.md](RESPONSIBLE_USE.md) before scanning a site that is not yours.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). To report a security issue, see [SECURITY.md](SECURITY.md).

## About

Acessivo Scanner is made by [Acessivo](https://acessivo.com), which also offers manual accessibility audits.

## License

[MIT](LICENSE), copyright 2026 Pedro Ferreira.
