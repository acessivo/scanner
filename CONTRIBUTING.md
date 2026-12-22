# Contributing to Acessivo Scanner

Thank you for helping. Headings are nested strictly so this file can be read by heading with a screen reader.

## Before you start

- For a bug, a wrong mapping or outdated legal data, open an issue with the matching template.
- For a larger change, open an issue first so we can agree on the approach.
- Read [RESPONSIBLE_USE.md](RESPONSIBLE_USE.md) and the [code of conduct](CODE_OF_CONDUCT.md).

## Setting up

You need Node.js 24 or later (the version in `.nvmrc` is the one used for development) and npm.

```sh
npm install
```

`npm install` also sets up a Git hook that checks each commit message (see "Commit messages").

Commands:

- `npm run build`: compile `src/` to `dist/`.
- `npm run typecheck`: type check everything, tests included.
- `npm run lint`: ESLint, with no warnings allowed.
- `npm run format`: format with Prettier; `npm run format:check` only checks.
- `npm test`: run the tests once; `npm run test:watch` reruns them on changes.
- `npm run fixtures`: serve the fixture site (`fixtures/site/`) on http://127.0.0.1:4173/ to look at it in a browser.

Continuous integration runs the type check, lint, format check and an audit of the runtime dependencies once, then builds and tests on Linux and Windows with every supported Node.js release (24 and 26). It also checks commit messages and the pull request title and description, and runs CodeQL.

## Accessibility

The tool must be accessible itself:

- Terminal output: plain lines, no spinners or box drawing, colour only as an extra, `label: value` records, and `--json` for machines.
- HTML reports conform to WCAG 2.2 AA and are checked with axe-core and by hand with a screen reader.
- Documentation: headings nested strictly, no tables or diagrams where a list will do.

## Standards and legal data

Success criteria, standard clauses, laws and mappings live in data files under `data/`. Every change to them cites the primary source and updates the "last reviewed" date.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/).

- The first line is `type(scope): summary`, at most 100 characters, in the imperative mood and lower case, with no full stop. The scope is optional.
- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`, plus `a11y` for accessibility fixes.
- A breaking change adds `!` after the type or scope, and a `BREAKING CHANGE:` paragraph in the body.
- Pull request titles follow the same format, because pull requests are squash merged and the title becomes the commit message.

Commits, pull requests, changelog entries and other messages or assets must not mention AI tools, including `Co-Authored-By` trailers or "generated with" footers.

## Pull requests

- Branch from `main`; `main` accepts changes only through pull requests with passing checks.
- Add an entry to `CHANGELOG.md` under "Unreleased".
- Fill in the pull request template.

## Releases

Maintainers release by updating `version` in `package.json` and moving the "Unreleased" changelog entries under a new version heading (`## [0.1.0] - 2026-12-22`) in a pull request, then tagging the merge commit (`git tag v0.1.0`) and pushing the tag. The release workflow checks the tag, runs the tests, publishes to npm with provenance through trusted publishing, and creates the GitHub release from the changelog.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
