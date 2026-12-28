import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import { consentData } from '../browser/consent.js';
import { axeRule, axeRulesData, selectAxeRules } from './axe-rules.js';
import { manualData } from './manual.js';
import { STATEMENT_ITEMS, statementsData } from './statements.js';
import { DEFAULT_PROFILE, profile, profilesData, selectProfiles } from './profiles.js';
import { clauseFor, standard, standardCriteria, standardsData } from './standards.js';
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

describe('standards and laws data', () => {
  const data = standardsData();
  const date = /^\d{4}-\d{2}(-\d{2})?$/;

  it('has each standard once, with sources, scope and a review date', () => {
    const ids = data.standards.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(data.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    for (const s of data.standards) {
      expect(s.sources.length, s.id).toBeGreaterThan(0);
      for (const src of s.sources) {
        expect(src.title, s.id).not.toBe('');
        expect(src.url, s.id).toMatch(/^https:\/\//);
      }
      expect(s.scope, s.id).not.toBe('');
      expect(s.wcag.note, s.id).not.toBe('');
      expect(s.lastReviewed, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      for (const d of s.dates) expect(d.date, s.id).toMatch(date);
      // A review older than a year is a warning, not a failure (SCANNER.md section 13).
      if (Date.now() - Date.parse(s.lastReviewed) > 365 * 24 * 60 * 60 * 1000) {
        console.warn(`${s.id} in data/standards.json was last reviewed on ${s.lastReviewed}.`);
      }
    }
  });

  it('covers the standards and laws of SCANNER.md section 4', () => {
    expect(data.standards.map((s) => s.id).sort()).toEqual([
      'eaa',
      'en-301-549-3.2.1',
      'uk-equality-act',
      'uk-psbar',
      'us-508',
      'us-ada-title-ii',
      'us-ada-title-iii',
      'wad',
    ]);
  });

  it('refers only to known standards, and gives requirements unique ids', () => {
    for (const s of data.standards) {
      if (s.wcag.role === 'presumption') {
        expect(s.wcag.standard && standard(s.wcag.standard), s.id).toBeDefined();
      }
      if (s.wcag.standard !== undefined) expect(standard(s.wcag.standard), s.id).toBeDefined();
      const inScope = new Set(criteriaInScope(s.wcag.version, s.wcag.level).map((c) => c.id));
      for (const c of s.wcag.excludedCriteria ?? [])
        expect(inScope.has(c), `${s.id} ${c}`).toBe(true);
      const ids = s.requirements.map((r) => r.id);
      expect(new Set(ids).size, s.id).toBe(ids.length);
      for (const r of s.requirements) {
        expect(r.check, `${s.id} ${r.id}`).not.toBe('');
        expect(r.condition === '', `${s.id} ${r.id}`).toBe(r.applies === 'always');
      }
    }
  });

  it('never makes a practical target a conformance target', () => {
    expect(standard('uk-equality-act')?.wcag.role).toBe('practical-target');
    expect(standard('us-ada-title-iii')?.wcag.role).toBe('practical-target');
    // No harmonised standard was cited under the European Accessibility Act on the last review.
    expect(standard('eaa')?.wcag.role).toBe('practical-target');
  });

  it('has been checked against the primary sources', () => {
    for (const s of data.standards) expect(s.status, s.id).toBe('reviewed');
  });

  it('leaves out 1.2.4 Captions (live) for the Web Accessibility Directive (EN 301 549 Table A.1)', () => {
    const wad = standard('wad');
    expect(wad).toBeDefined();
    if (!wad) return;
    const ids = standardCriteria(wad).map((c) => c.id);
    expect(ids).toHaveLength(49);
    expect(ids).not.toContain('1.2.4');
  });

  it('references the WCAG versions the standards are based on', () => {
    const at = (id: string) => {
      const w = standard(id)?.wcag;
      return w && `${w.version} ${w.level}`;
    };
    expect(at('en-301-549-3.2.1')).toBe('2.1 AA');
    expect(at('us-508')).toBe('2.0 AA');
    expect(at('us-ada-title-ii')).toBe('2.1 AA');
    expect(at('uk-psbar')).toBe('2.2 AA');
  });

  it('numbers EN 301 549 clause 9 after each WCAG 2.1 A and AA criterion', () => {
    const en = standard('en-301-549-3.2.1');
    expect(en).toBeDefined();
    if (!en) return;
    const criteria = standardCriteria(en);
    expect(criteria).toHaveLength(50);
    expect(clauseFor(en, '1.1.1')).toBe('9.1.1.1');
    expect(clauseFor(en, '4.1.1')).toBe('9.4.1.1');
    const s508 = standard('us-508');
    expect(s508 && clauseFor(s508, '1.1.1')).toBeUndefined();
  });
});

describe('profiles data', () => {
  const data = profilesData();

  it('has the profiles of SCANNER.md section 4, each naming known standards', () => {
    expect(data.profiles.map((p) => p.id)).toEqual([
      'wcag22-aa',
      'uk-public-sector',
      'uk',
      'eu-eaa',
      'eu-public-sector',
      'us-508',
      'us-ada',
      'all',
    ]);
    expect(profile(DEFAULT_PROFILE)?.standards).toEqual([]);
    for (const p of data.profiles) {
      for (const id of p.standards) expect(standard(id), `${p.id} ${id}`).toBeDefined();
      // A profile never scans below the WCAG version of its standards.
      for (const id of p.standards) {
        const s = standard(id);
        if (s)
          expect(
            compareCriteria(p.wcag.version, s.wcag.version),
            `${p.id} ${id}`,
          ).toBeGreaterThanOrEqual(0);
      }
    }
    expect(profile('all')?.standards).toHaveLength(standardsData().standards.length);
  });

  it('combines profiles at the highest WCAG version and level, with each standard once', () => {
    const both = selectProfiles(['eu-public-sector', 'eu-eaa']);
    expect([both.wcagVersion, both.level]).toEqual(['2.2', 'AA']);
    expect(both.standards.map((s) => s.id)).toEqual(['en-301-549-3.2.1', 'eaa', 'wad']);
    const s508 = selectProfiles(['us-508', 'us-508']);
    expect(s508.profiles).toEqual(['us-508']);
    expect([s508.wcagVersion, s508.level]).toEqual(['2.0', 'AA']);
    // A version or level asked for raises the scan, but never lowers it below a profile's.
    expect(selectProfiles(['us-508'], { wcagVersion: '2.1', level: 'AAA' })).toMatchObject({
      wcagVersion: '2.1',
      level: 'AAA',
    });
    expect(selectProfiles(['uk'], { wcagVersion: '2.0', level: 'A' })).toMatchObject({
      wcagVersion: '2.2',
      level: 'AA',
    });
    expect(selectProfiles([], { wcagVersion: '2.0', level: 'A' }).standards).toEqual([]);
    expect(() => selectProfiles(['uk', 'mars'])).toThrow(
      /Unknown profile: mars\. Known profiles: wcag22-aa,/,
    );
  });
});

describe('manual checks data', () => {
  const data = manualData();

  it('has a manual check for every WCAG criterion, in order', () => {
    expect(data.criteria.map((c) => c.id)).toEqual(wcagData().criteria.map((c) => c.id));
    expect(data.lastReviewed).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('uses only the methods and inventory parts it defines, and says what to check', () => {
    for (const c of data.criteria) {
      expect(c.check, c.id).not.toBe('');
      expect(c.pass, c.id).not.toBe('');
      expect(c.fail, c.id).not.toBe('');
      expect(c.how.length, c.id).toBeGreaterThan(0);
      for (const h of c.how) expect(data.methods[h], `${c.id} ${h}`).toBeDefined();
      for (const i of c.inventory) expect(data.inventory[i], `${c.id} ${i}`).toBeDefined();
    }
  });
});

describe('accessibility statement words', () => {
  it('has a valid pattern for pages, addresses and every item', () => {
    const data = statementsData();
    for (const source of [data.page, data.address, ...STATEMENT_ITEMS.map((i) => data.items[i])]) {
      expect(() => new RegExp(source, 'iu')).not.toThrow();
    }
    expect(Object.keys(data.items).sort()).toEqual([...STATEMENT_ITEMS].sort());
  });
});
