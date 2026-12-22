// Writes data/axe-rules.json, the mapping from axe-core rules to WCAG
// success criteria, from the tags of the installed axe-core version and the
// corrections in data/axe-rules.overrides.json.
//
// Usage:
//   node scripts/generate-axe-rules.mjs          write the file
//   node scripts/generate-axe-rules.mjs --check  exit 1 if the file is out of date
//
// Run it after every axe-core update and review the diff: it shows which
// rules were added, removed or mapped to other criteria.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
/** @type {typeof import('axe-core')} */
const axe = require('axe-core');

const root = new URL('../', import.meta.url);
const outFile = new URL('data/axe-rules.json', root);
const wcag = JSON.parse(readFileSync(new URL('data/wcag.json', root), 'utf8'));
const { overrides } = JSON.parse(
  readFileSync(new URL('data/axe-rules.overrides.json', root), 'utf8'),
);
const known = new Set(wcag.criteria.map((/** @type {{ id: string }} */ c) => c.id));

/** "wcag1410" to "1.4.10": principle and guideline numbers are one digit. */
function criterionFromTag(/** @type {string} */ tag) {
  const m = /^wcag(\d)(\d)(\d+)$/.exec(tag);
  return m ? `${m[1]}.${m[2]}.${m[3]}` : undefined;
}

const byId = (/** @type {string} */ a, /** @type {string} */ b) =>
  a.localeCompare(b, 'en', { numeric: true });

const rules = axe
  .getRules()
  .map((rule) => {
    const tagged = rule.tags.map(criterionFromTag).filter((c) => c !== undefined);
    const override = overrides[rule.ruleId];
    const criteria = [...new Set(override ? override.criteria : tagged)].sort(byId);
    for (const c of criteria) {
      if (!known.has(c)) throw new Error(`${rule.ruleId}: unknown success criterion ${c}`);
    }
    return {
      id: rule.ruleId,
      criteria,
      bestPractice: rule.tags.includes('best-practice'),
      experimental: rule.tags.includes('experimental'),
      deprecated: rule.tags.includes('deprecated'),
      ...(override ? { override: { reason: override.reason, source: override.source } } : {}),
    };
  })
  .sort((a, b) => a.id.localeCompare(b.id));

for (const id of Object.keys(overrides)) {
  if (!rules.some((r) => r.id === id)) throw new Error(`override for unknown rule ${id}`);
}

const doc = {
  title: 'axe-core rules mapped to WCAG success criteria',
  engine: 'axe-core',
  engineVersion: axe.version,
  sources: [`https://github.com/dequelabs/axe-core/blob/v${axe.version}/doc/rule-descriptions.md`],
  license:
    'Generated from the rule metadata of axe-core, Copyright Deque Systems, Inc., under the Mozilla Public License 2.0.',
  generatedBy: 'scripts/generate-axe-rules.mjs',
  rules,
};
const text = `${JSON.stringify(doc, null, 2)}\n`;

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(outFile, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // Missing file: out of date.
  }
  if (current !== text) {
    console.error('data/axe-rules.json is out of date. Run: npm run data:axe');
    process.exit(1);
  }
  console.log(`data/axe-rules.json is up to date with axe-core ${axe.version}.`);
} else {
  writeFileSync(outFile, text);
  console.log(`Wrote data/axe-rules.json: ${rules.length} rules from axe-core ${axe.version}.`);
}
