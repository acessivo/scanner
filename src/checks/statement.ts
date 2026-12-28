// Accessibility statement checks (SCANNER.md section 6): finding the
// statement and the items the GOV.UK sample statement and the EU model
// statement ask for. Pure functions over text, so they can be tested
// without a browser; every result still needs checking by hand.

import { STATEMENT_ITEMS, statementsData } from '../data/statements.js';
import type { StatementItem } from '../data/statements.js';
import type { WcagVersion } from '../data/wcag.js';

/** What the scanner found on a page that looks like an accessibility statement. */
export interface StatementFacts {
  /** For each item whose wording was found, the words around it. */
  items: Partial<Record<StatementItem, string>>;
  /** The compliance status claimed, when the wording says. */
  compliance?: 'fully' | 'partially' | 'not';
  /** The WCAG version named, the latest when several are. */
  wcagVersion?: WcagVersion;
  /** The date the statement was prepared, as YYYY-MM-DD. */
  prepared?: string;
  /** The date it was last reviewed or updated, as YYYY-MM-DD. */
  reviewed?: string;
  /** Email addresses and phone numbers found, to report problems. */
  contacts: number;
}

const pattern = (source: string): RegExp => new RegExp(source, 'iu');

/** Whether a page's title, main heading or address names an accessibility statement. */
export function looksLikeStatement(title: string, heading: string, url: string): boolean {
  const data = statementsData();
  const words = pattern(data.page);
  if (words.test(title) || words.test(heading)) return true;
  try {
    const u = new URL(url);
    return pattern(data.address).test(decodeURIComponent(u.pathname).toLowerCase());
  } catch {
    return false;
  }
}

/** Whether a link's name or address points to an accessibility statement. */
export function isStatementLink(name: string, href: string): boolean {
  const data = statementsData();
  if (pattern(data.page).test(name)) return true;
  try {
    const u = new URL(href);
    return pattern(data.address).test(decodeURIComponent(u.pathname).toLowerCase());
  } catch {
    return false;
  }
}

const MONTHS: Record<string, number> = {};
const MONTH_NAMES = [
  // English, Portuguese, Spanish, French, German, Italian, Dutch.
  ['january', 'janeiro', 'enero', 'janvier', 'januar', 'gennaio', 'januari', 'jan'],
  [
    'february',
    'fevereiro',
    'febrero',
    'février',
    'fevrier',
    'februar',
    'febbraio',
    'februari',
    'feb',
  ],
  ['march', 'março', 'marco', 'marzo', 'mars', 'märz', 'maerz', 'maart', 'mar'],
  ['april', 'abril', 'avril', 'aprile', 'apr'],
  ['may', 'maio', 'mayo', 'mai', 'maggio', 'mei'],
  ['june', 'junho', 'junio', 'juin', 'juni', 'giugno', 'jun'],
  ['july', 'julho', 'julio', 'juillet', 'juli', 'luglio', 'jul'],
  ['august', 'agosto', 'août', 'aout', 'augustus', 'aug'],
  ['september', 'setembro', 'septiembre', 'septembre', 'settembre', 'sep', 'sept'],
  ['october', 'outubro', 'octubre', 'octobre', 'oktober', 'ottobre', 'oct', 'okt'],
  ['november', 'novembre', 'noviembre', 'nov'],
  [
    'december',
    'dezembro',
    'diciembre',
    'décembre',
    'decembre',
    'dezember',
    'dicembre',
    'dec',
    'dez',
  ],
];
MONTH_NAMES.forEach((names, i) => {
  for (const n of names) MONTHS[n] = i + 1;
});
const MONTH = Object.keys(MONTHS)
  .sort((a, b) => b.length - a.length)
  .join('|');

function iso(year: number, month: number, day: number): string | undefined {
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1990 || year > 2100) {
    return undefined;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  if (d.getUTCMonth() !== month - 1) return undefined;
  return d.toISOString().slice(0, 10);
}

/**
 * The first date in the text: 2024-03-05, 5/3/2024 (day first, unless the
 * day cannot be a month), 5 March 2024, March 5, 2024, or the same with
 * month names in the other six languages ("5 de março de 2024").
 */
export function firstDate(text: string): string | undefined {
  const found: { at: number; date: string }[] = [];
  const add = (re: RegExp, make: (m: RegExpExecArray) => string | undefined): void => {
    const m = re.exec(text);
    if (!m) return;
    const date = make(m);
    if (date) found.push({ at: m.index, date });
  };
  add(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/, (m) => iso(Number(m[1]), Number(m[2]), Number(m[3])));
  add(/\b(\d{1,2})[./](\d{1,2})[./](\d{4})\b/, (m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    return b > 12 ? iso(Number(m[3]), a, b) : iso(Number(m[3]), b, a);
  });
  add(
    new RegExp(
      `\\b(\\d{1,2})(?:st|nd|rd|th|º|\\.)?\\s+(?:de\\s+|of\\s+)?(${MONTH})\\.?,?\\s+(?:de\\s+)?(\\d{4})\\b`,
      'iu',
    ),
    (m) => iso(Number(m[3]), MONTHS[(m[2] ?? '').toLowerCase()] ?? 0, Number(m[1])),
  );
  add(new RegExp(`\\b(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'iu'), (m) =>
    iso(Number(m[3]), MONTHS[(m[1] ?? '').toLowerCase()] ?? 0, Number(m[2])),
  );
  found.sort((a, b) => a.at - b.at);
  return found[0]?.date;
}

/** The words around a match, on one line. */
function excerpt(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + length + 80);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
}

/** Finds the items of a model statement in the text of a statement page. */
export function analyseStatement(text: string, contactLinks = 0): StatementFacts {
  const data = statementsData();
  const facts: StatementFacts = { items: {}, contacts: 0 };
  for (const item of STATEMENT_ITEMS) {
    const m = pattern(data.items[item]).exec(text);
    if (m) facts.items[item] = excerpt(text, m.index, m[0].length);
  }
  const status =
    /\b(fully|totalmente|plenamente|totalement|vollständig|vollstaendig|pienamente|volledig)\b|\b(partially|parcialmente|partiellement|teilweise|parzialmente|gedeeltelijk)\b|\b(not|non|não|nao|no|nicht|niet)\b/iu;
  const compliance = pattern(data.items.compliance).exec(text);
  if (compliance) {
    const s = status.exec(compliance[0]);
    facts.compliance = s?.[1] ? 'fully' : s?.[2] ? 'partially' : 'not';
  }
  const versions = [
    ...text.matchAll(/(?:wcag|web content accessibility guidelines)[^.\n]{0,30}?\b2\.([0-2])\b/giu),
  ]
    .map((m) => `2.${m[1] ?? '0'}` as WcagVersion)
    .sort();
  const latest = versions.at(-1);
  if (latest) facts.wcagVersion = latest;
  for (const key of ['prepared', 'reviewed'] as const) {
    const m = pattern(data.items[key]).exec(text);
    if (m) {
      const date = firstDate(text.slice(m.index, m.index + m[0].length + 80));
      if (date) facts[key] = date;
    }
  }
  facts.contacts = countContacts(text) + contactLinks;
  return facts;
}

const EMAIL = /^[\w.+-]{1,64}@[\w-]{1,63}(?:\.[\w-]{1,63}){1,8}$/;

/**
 * Email addresses and phone numbers in the text. Words are tested one by
 * one with an anchored, bounded pattern, and digits are counted character
 * by character, so a long page cannot make the checks slow.
 */
export function countContacts(text: string): number {
  let count = 0;
  for (const raw of text.split(/\s+/)) {
    if (raw.length > 200 || !raw.includes('@')) continue;
    let word = raw;
    while (word !== '' && '(<"\'['.includes(word.charAt(0))) word = word.slice(1);
    while (word !== '' && ')>"\'].,;:'.includes(word.charAt(word.length - 1))) {
      word = word.slice(0, -1);
    }
    if (EMAIL.test(word)) count += 1;
  }
  // Phone numbers: 9 to 15 digits, allowing a space, dot, hyphen, bracket
  // or plus between them.
  let digits = 0;
  let gap = 0;
  for (const c of text) {
    if (c >= '0' && c <= '9') {
      digits += 1;
      gap = 0;
    } else if (' -.()+'.includes(c) && digits > 0 && gap < 2) {
      gap += 1;
    } else {
      if (digits >= 9 && digits <= 15) count += 1;
      digits = 0;
      gap = 0;
    }
  }
  if (digits >= 9 && digits <= 15) count += 1;
  return count;
}
