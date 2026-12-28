# Standards and laws

Every scan reports against WCAG. A profile adds the standards and laws that reference it, so you do not need to know which standard uses which WCAG version. Reports never say that a site complies with a standard or law: automation tests only part of WCAG, and nothing in a report is legal advice.

## Profiles

Choose with `--profile`; combine with commas, for example `--profile uk-public-sector,eu-eaa`. `acessivo-scanner profiles` lists them.

| Profile               | Scans at    | Standards and laws                                  |
| --------------------- | ----------- | --------------------------------------------------- |
| `wcag22-aa` (default) | WCAG 2.2 AA | none, WCAG only                                     |
| `uk-public-sector`    | WCAG 2.2 AA | Public Sector Bodies Accessibility Regulations 2018 |
| `uk`                  | WCAG 2.2 AA | Equality Act 2010, as legal context                 |
| `eu-eaa`              | WCAG 2.2 AA | EN 301 549 V3.2.1, European Accessibility Act       |
| `eu-public-sector`    | WCAG 2.1 AA | EN 301 549 V3.2.1, Web Accessibility Directive      |
| `us-508`              | WCAG 2.0 AA | Section 508                                         |
| `us-ada`              | WCAG 2.2 AA | ADA Titles II and III                               |
| `all`                 | WCAG 2.2 AA | all of the above                                    |

A scan with several profiles runs once, at the highest WCAG version and level among them. `--wcag` and `--level` can raise that, but never lower it below what a profile needs. Without `--profile`, `--wcag` and `--level` choose the version and level, and no standard is reported.

## What the report shows

The "Standards and laws" section has one part per standard or law:

- how it uses WCAG: as a conformance target (EN 301 549 clause 9, Section 508, ADA Title II, the UK regulations); through a presumption of conformity with another standard (the Web Accessibility Directive, through EN 301 549); or only as a practical target, never a conformance target (the Equality Act 2010, ADA Title III, and the European Accessibility Act until a harmonised standard is cited under it). A later WCAG version may be shown as recommended;
- who and what it applies to, and its key dates;
- what automation found for the criteria it includes, with the criteria that have failures or need review, their clause numbers (such as 9.1.1.1 in EN 301 549) and links to the issues. A standard based on an older WCAG version includes only that version's criteria, with their names in that version. 4.1.1 Parsing, removed in WCAG 2.2, is shown as always satisfied for HTML, as the W3C errata say. The Web Accessibility Directive leaves out 1.2.4 Captions (live), as EN 301 549 Table A.1 does;
- its requirements outside WCAG, such as the accessibility statement or support documentation, to check by hand, with what the scanner found about the accessibility statement next to the statement requirements;
- its sources and the date they were last checked.

`results.json` has the same information in `standards`, with a copy of each standard's entry, so reports can be written again without the data files. The selected profiles are in `settings.profiles`.

With `uk-public-sector` or `eu-public-sector`, the section starts with what the scanner found about the accessibility statement: where it is, whether the home page and the other pages link to it, its compliance status, the WCAG version it names, its dates, and notes on what is missing or out of date (see [the scanner's own checks](checks.md#accessibility-statement)).

## The data

Profiles are in `data/profiles.json` and standards and laws in `data/standards.json`. See [the data files](data.md) for how they are kept up to date.
