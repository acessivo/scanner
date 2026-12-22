// Checks commit messages, and pull request titles and descriptions, against
// the conventions in CONTRIBUTING.md:
// - the first line follows Conventional Commits;
// - no attribution lines or mentions of AI tools.
//
// Usage:
//   node scripts/check-commit-msg.mjs <file>          (commit-msg hook)
//   node scripts/check-commit-msg.mjs --range A..B    (every commit in a range)
//   node scripts/check-commit-msg.mjs --pr            (PR_TITLE and PR_BODY env)
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
  'a11y',
];
const HEADER = new RegExp(`^(${TYPES.join('|')})(\\([a-z0-9-/]+\\))?!?: \\S.{0,98}$`);
const MAX_HEADER = 100;

const AI_NAMES =
  /\b(claude|anthropic|copilot|chatgpt|openai|gpt-?\d|gemini|bard|cursor|codeium|windsurf|tabnine|devin|aider|codex|llm)\b/i;
const FORBIDDEN = [
  {
    test: (line) => /^co-authored-by:/i.test(line) && AI_NAMES.test(line),
    why: 'Co-Authored-By trailer naming an AI tool',
  },
  {
    test: (line) => /generated (with|by)\b/i.test(line) && AI_NAMES.test(line),
    why: '"Generated with/by" line naming an AI tool',
  },
  { test: (line) => /\u{1F916}/u.test(line), why: 'robot emoji attribution' },
  { test: (line) => /\bnoreply@anthropic\.com\b/i.test(line), why: 'AI tool email address' },
];

/** @param {string} text @param {string} label @param {{ header: boolean }} opts */
function check(text, label, opts) {
  const errors = [];
  const lines = text
    .split('\n')
    .filter((line) => !line.startsWith('#')) // git comment lines in the hook
    .map((line) => line.trimEnd());
  const header = lines.find((line) => line.trim() !== '') ?? '';

  const isMergeOrRevert = /^(Merge |Revert ")/.test(header);
  if (opts.header && !isMergeOrRevert) {
    if (header.length > MAX_HEADER) {
      errors.push(`first line is ${header.length} characters; the limit is ${MAX_HEADER}`);
    } else if (!HEADER.test(header)) {
      errors.push(
        `first line "${header}" does not follow "type(scope): summary"; types: ${TYPES.join(', ')}`,
      );
    }
  }
  for (const line of lines) {
    for (const rule of FORBIDDEN) {
      if (rule.test(line)) errors.push(`${rule.why}: "${line.trim()}"`);
    }
  }
  return errors.map((e) => `${label}: ${e}`);
}

const args = process.argv.slice(2);
let errors = [];

if (args[0] === '--range') {
  const range = args[1];
  if (!range) throw new Error('--range needs a value such as origin/main..HEAD');
  const shas = execFileSync('git', ['rev-list', '--no-merges', range], { encoding: 'utf8' })
    .split('\n')
    .filter(Boolean);
  for (const sha of shas) {
    const body = execFileSync('git', ['log', '-1', '--format=%B', sha], { encoding: 'utf8' });
    errors.push(...check(body, `commit ${sha.slice(0, 12)}`, { header: true }));
  }
} else if (args[0] === '--pr') {
  errors.push(...check(process.env.PR_TITLE ?? '', 'pull request title', { header: true }));
  errors.push(...check(process.env.PR_BODY ?? '', 'pull request description', { header: false }));
} else if (args[0]) {
  errors.push(...check(readFileSync(args[0], 'utf8'), 'commit message', { header: true }));
} else {
  console.error('Usage: check-commit-msg.mjs <file> | --range A..B | --pr');
  process.exit(2);
}

if (errors.length > 0) {
  console.error(errors.join('\n'));
  console.error('\nSee "Commit messages" in CONTRIBUTING.md.');
  process.exit(1);
}
