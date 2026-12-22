# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

### Added

- Repository setup: license, read me and community files.
- Tooling: TypeScript, ESLint, Prettier and Vitest, with a commit message check.
- Continuous integration on Linux and Windows with Node.js 24 and 26, CodeQL and Dependabot.
- Fixture site with known accessibility issues, served locally for the tests (`npm run fixtures` to browse it).
- WCAG 2.0, 2.1 and 2.2 success criteria data (`data/wcag.json`), and the mapping of axe-core rules to success criteria (`data/axe-rules.json`), generated from axe-core with reviewed corrections.
