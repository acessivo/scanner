import { describe, expect, it } from 'vitest';

import { standard } from '../data/standards.js';
import type { Standard } from '../data/standards.js';
import { standardsResults } from './standards.js';
import { criteriaResults } from './summary.js';
import type { Issue } from './types.js';

const get = (id: string): Standard => {
  const s = standard(id);
  if (!s) throw new Error(`no ${id}`);
  return s;
};

const issue = (criteria: string[], outcome: Issue['outcome']): Issue => ({
  id: 1,
  fingerprint: 'f',
  engine: 'axe-core',
  ruleId: 'r',
  outcome,
  impact: 'serious',
  criteria,
  bestPractice: false,
  page: 1,
  pageUrl: 'https://example.com/',
  states: ['desktop'],
  description: '',
  help: '',
  helpUrl: 'https://example.com/',
  nodes: [],
});

describe('standardsResults', () => {
  const issues = [issue(['1.1.1'], 'fail'), issue(['2.4.11'], 'needs-review')];
  const criteria = criteriaResults('2.2', 'AA', issues, new Map([['1.4.3', ['color-contrast']]]));

  it('gives each criterion of the standard the status of the scan, with its clause number', () => {
    const [en] = standardsResults([get('en-301-549-3.2.1')], criteria, issues);
    expect(en?.criteria).toHaveLength(50);
    expect(en?.criteria.find((c) => c.id === '1.1.1')).toMatchObject({
      clause: '9.1.1.1',
      status: 'fail',
      failures: 1,
    });
    expect(en?.criteria.find((c) => c.id === '1.4.3')?.status).toBe('no-failures-found');
    // 2.4.11 is new in WCAG 2.2, outside EN 301 549 V3.2.1.
    expect(en?.criteria.some((c) => c.id === '2.4.11')).toBe(false);
    expect(en?.counts).toMatchObject({ fail: 1, 'needs-review': 0, 'satisfied-by-errata': 1 });
  });

  it('treats 4.1.1 Parsing as satisfied under the errata, and uses the names of the older version', () => {
    const [s508] = standardsResults([get('us-508')], criteria, issues);
    expect(s508?.criteria.find((c) => c.id === '4.1.1')?.status).toBe('satisfied-by-errata');
    expect(s508?.criteria.find((c) => c.id === '1.1.1')?.clause).toBeUndefined();
  });

  it('leaves out the criteria a standard excludes', () => {
    const [wad] = standardsResults([get('wad')], criteria, issues);
    expect(wad?.criteria).toHaveLength(49);
    expect(wad?.criteria.some((c) => c.id === '1.2.4')).toBe(false);
  });
});
