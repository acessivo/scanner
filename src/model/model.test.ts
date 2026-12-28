import { describe, expect, it } from 'vitest';

import { ownIssue } from '../checks/rules.js';
import { issueFingerprint, nodeFingerprint, normalizeSelector, urlPath } from './fingerprint.js';
import { mergeEngines, mergeStates } from './merge.js';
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

  it('redacts the values of form fields', () => {
    expect(redactHtml('<input type="email" name="email" value="ana@example.com">')).toBe(
      '<input type="email" name="email" value="[redacted]">',
    );
    expect(redactHtml('<input value=Lisbon>')).toBe('<input value="[redacted]">');
    expect(redactHtml('<option value="42" selected>Ana</option>')).toBe(
      '<option value="[redacted]" selected>Ana</option>',
    );
    expect(redactHtml('<textarea name="msg">Hello, my address is</textarea>')).toBe(
      '<textarea name="msg">[redacted]</textarea>',
    );
    expect(redactHtml('<textarea name="msg">Cut off at')).toBe('<textarea name="msg">[redacted]');
  });

  it('keeps empty values and the labels of input buttons', () => {
    for (const html of [
      '<input type="text" value="">',
      '<textarea name="msg"></textarea>',
      '<input type="submit" value="Send">',
      "<input type=reset value='Clear'>",
      '<button type="submit">Go</button>',
    ]) {
      expect(redactHtml(html)).toBe(html);
    }
  });

  it('redacts attributes that look like secrets, and csrf meta tags', () => {
    expect(redactHtml('<form data-csrf-token="s3cr3t" id="f">')).toBe(
      '<form data-csrf-token="[redacted]" id="f">',
    );
    expect(redactHtml('<meta name="csrf-token" content="abc">')).toBe(
      '<meta name="csrf-token" content="[redacted]">',
    );
  });

  it('applies to the snippets of the scanner’s own checks', () => {
    const issue = ownIssue('focus-not-visible', 'needs-review', [
      { selector: '#q', html: '<input id="q" value="ana@example.com">', summary: '' },
    ]);
    expect(issue.nodes[0]?.html).toBe('<input id="q" value="[redacted]">');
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

describe('mergeEngines', () => {
  const base = (over: Partial<StateIssue>): StateIssue => ({
    engine: 'axe-core',
    ruleId: 'image-alt',
    outcome: 'fail',
    impact: 'critical',
    criteria: ['1.1.1'],
    bestPractice: false,
    description: 'd',
    help: 'Images must have alternative text',
    helpUrl: 'https://example.com/axe',
    nodes: [{ selector: 'img.logo', html: '<img>', summary: 'Fix: add alt' }],
    ...over,
  });
  const ibm = (over: Partial<StateIssue>): StateIssue =>
    base({
      engine: 'ibm-equal-access',
      ruleId: 'img_alt_valid',
      impact: 'serious',
      help: 'Images must have accessible names',
      helpUrl: 'https://example.com/ibm',
      ...over,
    });

  it('reports an element both engines find for a shared criterion once, with both messages', () => {
    const stats = { merged: 0, added: 0 };
    const out = mergeEngines(
      [base({})],
      [ibm({ nodes: [{ selector: 'img.logo', html: '<img>', summary: 'No accessible name' }] })],
      stats,
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.nodes[0]?.summary).toBe(
      'Fix: add alt\n\nIBM Equal Access (img_alt_valid): No accessible name',
    );
    expect(out[0]?.alsoFoundBy).toEqual([
      {
        engine: 'ibm-equal-access',
        ruleId: 'img_alt_valid',
        help: 'Images must have accessible names',
        helpUrl: 'https://example.com/ibm',
      },
    ]);
    expect(stats).toEqual({ merged: 1, added: 0 });
  });

  it('keeps elements only the second engine finds, and different criteria, apart', () => {
    const stats = { merged: 0, added: 0 };
    const out = mergeEngines(
      [base({})],
      [
        ibm({
          nodes: [
            { selector: 'img.logo', html: '<img>', summary: 'a' },
            { selector: 'img.hero', html: '<img>', summary: 'b' },
          ],
        }),
        ibm({
          ruleId: 'other',
          criteria: ['2.4.4'],
          nodes: [{ selector: 'img.logo', html: '', summary: 'c' }],
        }),
      ],
      stats,
    );
    expect(out.map((i) => [i.ruleId, i.nodes.map((n) => n.selector)])).toEqual([
      ['image-alt', ['img.logo']],
      ['img_alt_valid', ['img.hero']],
      ['other', ['img.logo']],
    ]);
    expect(stats).toEqual({ merged: 1, added: 2 });
  });

  it('never lets a "needs review" absorb a failure, or merge into best practices', () => {
    const out = mergeEngines(
      [base({ outcome: 'needs-review' }), base({ ruleId: 'bp', bestPractice: true, criteria: [] })],
      [ibm({})],
    );
    expect(out.map((i) => i.ruleId)).toEqual(['image-alt', 'bp', 'img_alt_valid']);
    expect(out[0]?.alsoFoundBy).toBeUndefined();
  });

  it('keeps alsoFoundBy when merging states', () => {
    const merged = mergeEngines([base({})], [ibm({})]);
    const out = mergeStates([
      { state: 'desktop', issues: [base({})] },
      { state: 'mobile', issues: merged },
    ]);
    expect(out[0]?.alsoFoundBy?.map((a) => a.ruleId)).toEqual(['img_alt_valid']);
  });
});
