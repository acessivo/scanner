// The IBM Equal Access Accessibility Checker engine, as a second rule
// engine (SCANNER.md section 6). It runs in the page like axe-core; its
// violations become failures, its potential violations and manual checks
// become "needs review", and its recommendations are best practices.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

import type { Page } from 'playwright';

import type { WcagLevel, WcagVersion } from '../data/wcag.js';
import { HELPERS } from '../browser/consent-page.js';
import { redactHtml } from '../model/redact.js';
import type { Impact, Outcome } from '../model/types.js';
import type { PageIssue } from './axe.js';

export const IBM_ENGINE = 'ibm-equal-access';
export const IBM_PACKAGE = 'accessibility-checker-engine';

const require = createRequire(import.meta.url);

function packageDir(): string {
  return dirname(require.resolve(`${IBM_PACKAGE}/package.json`));
}

export function ibmVersion(): string {
  return (require(`${IBM_PACKAGE}/package.json`) as { version: string }).version;
}

let source: string | undefined;

/** The engine's browser build, read once. */
function engineSource(): string {
  source ??= readFileSync(join(packageDir(), 'ace.js'), 'utf8');
  return source;
}

let helpBase: string | undefined;

/**
 * The rule documentation for the installed engine version: the dated
 * archive of that version, so links keep describing the rules that ran.
 */
export function ibmHelpBase(): string {
  if (helpBase) return helpBase;
  const archives = JSON.parse(readFileSync(join(packageDir(), 'archives.json'), 'utf8')) as {
    id: string;
    version?: string;
    path: string;
  }[];
  const version = ibmVersion();
  const dated = archives.find((a) => a.id !== 'latest' && a.version === version);
  helpBase = `https://able.ibm.com/rules${dated?.path ?? '/archives/latest'}/doc/en-US/`;
  return helpBase;
}

/** The engine's guideline for a WCAG version; it covers levels A and AA. */
export function ibmGuideline(version: WcagVersion): string {
  return `WCAG_${version.replace('.', '_')}`;
}

/**
 * Impact from the engine's toolkit level (1 is the most important, 3 the
 * least), since the engine has no impact of its own.
 */
const TOOLKIT_IMPACT: Partial<Record<string, Impact>> = {
  '1': 'serious',
  '2': 'moderate',
  '3': 'minor',
};

/** One result of the engine, as returned by the page script. */
interface RawResult {
  ruleId: string;
  reasonId: string;
  policy: string;
  kind: string;
  selector: string;
  xpath: string;
  html: string;
  message: string;
}

interface RawReport {
  results: RawResult[];
  /** Rule id to its WCAG criteria in the guideline, and its toolkit level. */
  rules: Partial<Record<string, { criteria: string[]; level: string; toolkit: string }>>;
  /** Rule id to the rule's message, used as its heading. */
  headings: Partial<Record<string, string>>;
  /** Rules that ran on at least one element. */
  applied: string[];
}

/**
 * Runs the engine on the page and returns its results, with a CSS selector
 * for each element. An element axe-core also reported gets axe-core's
 * selector from `known`, so the two engines' results can be merged.
 * Elements inside `exclude` are left out.
 */
const RUN = String.raw`async ({ guideline, levels, known, exclude }) => {
  ${HELPERS}
  const checker = new ace.Checker();
  const report = await checker.check(document, [guideline]);
  const g = checker.getGuidelines().find((x) => x.id === guideline);
  const rules = {};
  for (const cp of g ? g.checkpoints : []) {
    if (!levels.includes(cp.wcagLevel)) continue;
    for (const r of cp.rules || []) {
      const entry = rules[r.id] || (rules[r.id] = { criteria: [], level: r.level, toolkit: String(r.toolkitLevel || '') });
      if (!entry.criteria.includes(cp.num)) entry.criteria.push(cp.num);
    }
  }
  const byXpath = (xpath) => {
    try {
      return document.evaluate(xpath, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
    } catch { return null; }
  };
  const knownEls = [];
  for (const s of known) {
    try { const el = document.querySelector(s); if (el) knownEls.push([el, s]); } catch {}
  }
  const skip = exclude.flatMap((s) => { try { return [...document.querySelectorAll(s)]; } catch { return []; } });
  const applied = new Set();
  const headings = {};
  const results = [];
  for (const r of report.results) {
    applied.add(r.ruleId);
    const [policy, kind] = r.value;
    if (kind === 'PASS') continue;
    const xpath = (r.path && r.path.dom) || '';
    const el = byXpath(xpath);
    if (el && skip.some((x) => x === el || x.contains(el))) continue;
    const match = el && knownEls.find(([k]) => k === el);
    headings[r.ruleId] = (report.nls && report.nls[r.ruleId] && report.nls[r.ruleId][0]) || r.ruleId;
    results.push({
      ruleId: r.ruleId,
      reasonId: String(r.reasonId),
      policy,
      kind,
      selector: match ? match[1] : el && el.nodeType === 1 ? cssPath(el) : xpath,
      xpath,
      html: r.snippet || '',
      message: r.message || '',
    });
  }
  return { results, rules, headings, applied: [...applied] };
}`;

function levelsFor(level: WcagLevel): string[] {
  return level === 'A' ? ['A'] : ['A', 'AA'];
}

function outcomeOf(r: RawResult): Outcome | undefined {
  if (r.kind === 'FAIL') return 'fail';
  if (r.kind === 'POTENTIAL' || r.kind === 'MANUAL') return 'needs-review';
  return undefined;
}

/** Groups the engine's results into issues, one per rule and outcome. */
export function toIbmIssues(report: RawReport): PageIssue[] {
  const issues = new Map<string, PageIssue>();
  for (const r of report.results) {
    const outcome = outcomeOf(r);
    if (!outcome || r.policy === 'INFORMATION') continue;
    const rule = report.rules[r.ruleId];
    // Recommendations, and rules outside the chosen guideline and level,
    // are best practices: reported apart from the WCAG results.
    const bestPractice = r.policy !== 'VIOLATION' || !rule || rule.criteria.length === 0;
    const key = `${r.ruleId}\u0000${outcome}`;
    let issue = issues.get(key);
    if (!issue) {
      issue = {
        engine: IBM_ENGINE,
        ruleId: r.ruleId,
        outcome,
        impact: TOOLKIT_IMPACT[rule?.toolkit ?? ''] ?? null,
        criteria: bestPractice ? [] : [...rule.criteria],
        bestPractice,
        description: report.headings[r.ruleId] ?? r.ruleId,
        help: report.headings[r.ruleId] ?? r.ruleId,
        helpUrl: `${ibmHelpBase()}${r.ruleId}.html`,
        nodes: [],
      };
      issues.set(key, issue);
    }
    if (issue.nodes.some((n) => n.selector === r.selector)) continue;
    issue.nodes.push({
      selector: r.selector,
      ...(r.xpath ? { xpath: r.xpath } : {}),
      html: redactHtml(r.html),
      summary: r.message,
    });
  }
  return [...issues.values()];
}

export interface IbmPageResult {
  issues: PageIssue[];
  /** Rules that ran on at least one element and test a criterion in scope. */
  applied: string[];
  /** Rule id to its criteria, for the rules that ran. */
  criteria: Record<string, string[]>;
}

/** Runs the engine on a loaded page. */
export async function runIbm(
  page: Page,
  settings: { wcagVersion: WcagVersion; level: WcagLevel },
  context: { known?: string[]; exclude?: string[] } = {},
): Promise<IbmPageResult> {
  // evaluate is not subject to the page's Content Security Policy, unlike a script tag.
  await page.evaluate(engineSource());
  const report = await page.evaluate<RawReport>(
    `(${RUN})(${JSON.stringify({
      guideline: ibmGuideline(settings.wcagVersion),
      levels: levelsFor(settings.level),
      known: context.known ?? [],
      exclude: context.exclude ?? [],
    })})`,
  );
  const criteria: Record<string, string[]> = {};
  for (const id of report.applied) {
    const c = report.rules[id]?.criteria;
    if (c && c.length > 0) criteria[id] = c;
  }
  return {
    issues: toIbmIssues(report),
    applied: Object.keys(criteria),
    criteria,
  };
}
