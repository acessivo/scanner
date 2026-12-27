import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { consentData } from '../browser/consent.js';
import { axeRule, axeRulesData, selectAxeRules } from './axe-rules.js';
import {
  compareCriteria,
  criteriaInScope,
  criterion,
  criterionName,
  WCAG_VERSIONS,
  wcagData,
} from './wcag.js';

describe('WCAG data', () => {
  const data = wcagData();

  it('has every success criterion once, in order', () => {
    const ids = data.criteria.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort(compareCriteria)).toEqual(ids);
  });

  it('has the published number of criteria for each version', () => {
    // WCAG 2.0: 61; 2.1: 78; 2.2: 86 (4.1.1 removed, 9 added).
    expect(criteriaInScope('2.0', 'AAA')).toHaveLength(61);
    expect(criteriaInScope('2.1', 'AAA')).toHaveLength(78);
    expect(criteriaInScope('2.2', 'AAA')).toHaveLength(86);
  });

  it('has the published number of A and AA criteria for each version', () => {
    expect(criteriaInScope('2.0', 'AA')).toHaveLength(38);
    expect(criteriaInScope('2.1', 'AA')).toHaveLength(50);
    expect(criteriaInScope('2.2', 'AA')).toHaveLength(55);
    expect(criteriaInScope('2.2', 'A')).toHaveLength(31);
  });

  it('keeps 4.1.1 Parsing in 2.0 and 2.1 only', () => {
    expect(criteriaInScope('2.1', 'A').some((c) => c.id === '4.1.1')).toBe(true);
    expect(criteriaInScope('2.2', 'A').some((c) => c.id === '4.1.1')).toBe(false);
  });

  it('links each criterion to its guideline and principle', () => {
    const guidelines = new Map(data.guidelines.map((g) => [g.id, g]));
    const principles = new Map(data.principles.map((p) => [p.id, p.name]));
    for (const c of data.criteria) {
      expect(c.id.startsWith(`${c.guideline}.`), c.id).toBe(true);
      expect(guidelines.has(c.guideline), c.id).toBe(true);
      expect(principles.get(c.id.charAt(0)), c.id).toBe(c.principle);
      expect(c.understanding).toMatch(/^https:\/\/www\.w3\.org\/WAI\/WCAG22\/Understanding\//);
      expect(c.howToMeet).toMatch(/^https:\/\/www\.w3\.org\/WAI\/WCAG22\/quickref\/#/);
    }
  });

  it('records its sources and a review date', () => {
    expect(data.sources.length).toBeGreaterThan(0);
    expect(data.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    // A review older than a year is a warning, not a failure (SCANNER.md section 13).
    const age = Date.now() - Date.parse(data.lastReviewed);
    if (age > 365 * 24 * 60 * 60 * 1000) {
      console.warn(`data/wcag.json was last reviewed on ${data.lastReviewed}; review it again.`);
    }
  });

  it('uses the former name of a renamed criterion', () => {
    const c = criterion('2.5.5');
    expect(c && criterionName(c, '2.1')).toBe('Target Size');
    expect(c && criterionName(c, '2.2')).toBe('Target Size (Enhanced)');
  });
});

describe('axe-core rule mapping', () => {
  it('is up to date with the installed axe-core', () => {
    expect(() =>
      execFileSync(process.execPath, ['scripts/generate-axe-rules.mjs', '--check'], {
        stdio: 'pipe',
      }),
    ).not.toThrow();
  });

  it('maps only to known criteria', () => {
    for (const rule of axeRulesData().rules) {
      for (const id of rule.criteria) expect(criterion(id), `${rule.id} ${id}`).toBeDefined();
    }
  });

  it('maps the rules the fixture site relies on', () => {
    expect(axeRule('image-alt')?.criteria).toEqual(['1.1.1']);
    expect(axeRule('color-contrast')?.criteria).toEqual(['1.4.3']);
    expect(axeRule('html-has-lang')?.criteria).toEqual(['3.1.1']);
  });

  it('selects rules by version and level', () => {
    const aa22 = selectAxeRules({ version: '2.2', level: 'AA', bestPractices: false });
    expect(aa22).toContain('color-contrast');
    expect(aa22).toContain('target-size');
    expect(aa22).not.toContain('color-contrast-enhanced');
    expect(aa22).not.toContain('region');

    const aa20 = selectAxeRules({ version: '2.0', level: 'AA', bestPractices: false });
    expect(aa20).not.toContain('target-size');
    expect(aa20).not.toContain('autocomplete-valid');

    const a22 = selectAxeRules({ version: '2.2', level: 'A', bestPractices: false });
    expect(a22).not.toContain('color-contrast');

    const aaa = selectAxeRules({ version: '2.2', level: 'AAA', bestPractices: false });
    expect(aaa).toContain('color-contrast-enhanced');
  });

  it('adds best practices only when asked, and never experimental or deprecated rules', () => {
    const withBp = selectAxeRules({ version: '2.2', level: 'AA', bestPractices: true });
    expect(withBp).toContain('region');
    for (const v of WCAG_VERSIONS) {
      const ids = selectAxeRules({ version: v, level: 'AAA', bestPractices: true });
      expect(ids).not.toContain('duplicate-id');
      expect(ids).not.toContain('p-as-heading');
    }
  });
});

describe('cookie banner data', () => {
  const data = consentData();

  it('has a review date and sources', () => {
    expect(data.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(data.sources.length).toBeGreaterThan(0);
  });

  it('gives every platform a banner, choices and sources', () => {
    const ids = data.platforms.map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const p of data.platforms) {
      expect(p.banner, p.id).not.toBe('');
      expect(p.sources.length, p.id).toBeGreaterThan(0);
      for (const url of p.sources) expect(url, p.id).toMatch(/^https:\/\//);
      expect((p.reject ?? []).length + (p.accept ?? []).length, p.id).toBeGreaterThan(0);
    }
  });

  it('has the three word lists for every language, in lower case', () => {
    expect(Object.keys(data.words).sort()).toEqual(['de', 'en', 'es', 'fr', 'it', 'nl', 'pt']);
    for (const [lang, w] of Object.entries(data.words)) {
      for (const list of [w.banner, w.reject, w.accept]) {
        expect(list.length, lang).toBeGreaterThan(0);
        for (const word of list) expect(word, lang).toBe(word.toLowerCase());
      }
    }
  });
});
