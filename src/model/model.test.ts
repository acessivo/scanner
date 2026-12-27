import { describe, expect, it } from 'vitest';

import { issueFingerprint, nodeFingerprint, normalizeSelector, urlPath } from './fingerprint.js';
import { mergeStates } from './merge.js';
import type { StateIssue } from './merge.js';
import { redactHtml } from './redact.js';

describe('redactHtml', () => {
  it('redacts values of password and hidden inputs', () => {
    expect(redactHtml('<input type="password" value="hunter2">')).toBe(
      '<input type="password" value="[redacted]">',
    );
    expect(redactHtml("<input value='abc' type=hidden name=x>")).toBe(
      '<input value="[redacted]" type=hidden name=x>',
    );
  });

  it('keeps values of other inputs', () => {
    expect(redactHtml('<input type="text" value="Lisbon">')).toBe(
      '<input type="text" value="Lisbon">',
    );
  });

  it('redacts attributes that look like secrets, and csrf meta tags', () => {
    expect(redactHtml('<form data-csrf-token="s3cr3t" id="f">')).toBe(
      '<form data-csrf-token="[redacted]" id="f">',
    );
    expect(redactHtml('<meta name="csrf-token" content="abc">')).toBe(
      '<meta name="csrf-token" content="[redacted]">',
    );
  });

  it('keeps attributes that only mention a secret word in their value', () => {
    const html = '<input type="password" id="password" autocomplete="current-password">';
    expect(redactHtml(html)).toBe(html);
  });
});

describe('fingerprints', () => {
  it('ignores generated hashes in class names', () => {
    expect(normalizeSelector('.card_3f9a2c > .title')).toBe('.card > .title');
    expect(normalizeSelector('#main .decade')).toBe('#main .decade');
  });

  it('use the path, not the origin', () => {
    expect(urlPath('https://example.com/a?b=1#c')).toBe('/a?b=1');
    const a = issueFingerprint('axe-core', 'image-alt', 'fail', ['1.1.1'], 'https://a.example/x');
    const b = issueFingerprint('axe-core', 'image-alt', 'fail', ['1.1.1'], 'http://b.example/x');
    expect(a).toBe(b);
    expect(issueFingerprint('axe-core', 'image-alt', 'needs-review', ['1.1.1'], '/x')).not.toBe(
      issueFingerprint('axe-core', 'image-alt', 'fail', ['1.1.1'], '/x'),
    );
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    expect(nodeFingerprint(a, '.x_12ab34')).toBe(nodeFingerprint(a, '.x_98cd76'));
  });
});

describe('mergeStates', () => {
  const issue = (selectors: string[], outcome: 'fail' | 'needs-review' = 'fail'): StateIssue => ({
    engine: 'axe-core',
    ruleId: 'button-name',
    outcome,
    impact: 'critical',
    criteria: ['4.1.2'],
    bestPractice: false,
    description: 'd',
    help: 'h',
    helpUrl: 'https://example.com/',
    nodes: selectors.map((selector) => ({
      selector,
      html: '<button></button>',
      summary: 's',
      screenshot: `evidence/${selector.slice(1)}.png`,
    })),
  });

  it('reports an element found in several states once, with its states', () => {
    const merged = mergeStates([
      { state: 'desktop', issues: [issue(['#a'])] },
      { state: 'mobile', issues: [issue(['#a', '#b'])] },
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.states).toEqual(['desktop', 'mobile']);
    expect(merged[0]?.nodes.map((n) => [n.selector, n.states])).toEqual([
      ['#a', ['desktop', 'mobile']],
      ['#b', ['mobile']],
    ]);
    expect(merged[0]?.nodes[0]?.screenshot).toBe('evidence/a.png');
  });

  it('keeps issues with different outcomes apart', () => {
    const merged = mergeStates([
      { state: 'desktop', issues: [issue(['#a'])] },
      { state: 'dark', issues: [issue(['#a'], 'needs-review')] },
    ]);
    expect(merged.map((m) => [m.outcome, m.states])).toEqual([
      ['fail', ['desktop']],
      ['needs-review', ['dark']],
    ]);
  });
});
