import { describe, expect, it } from 'vitest';

import {
  analyseStatement,
  countContacts,
  firstDate,
  isStatementLink,
  looksLikeStatement,
} from './statement.js';

describe('accessibility statement checks', () => {
  it('recognises statement pages and links in several languages', () => {
    expect(
      looksLikeStatement('Accessibility statement for Example', '', 'https://a.example/x'),
    ).toBe(true);
    expect(looksLikeStatement('Home', 'Declaração de acessibilidade', 'https://a.example/x')).toBe(
      true,
    );
    expect(looksLikeStatement('Home', '', 'https://a.example/accessibility-statement/')).toBe(true);
    expect(looksLikeStatement('Home', '', 'https://a.example/acessibilidade')).toBe(true);
    expect(looksLikeStatement('Accessible design tips', 'Blog', 'https://a.example/blog/a')).toBe(
      false,
    );
    expect(isStatementLink('Accessibility', 'https://a.example/accessibility')).toBe(true);
    expect(isStatementLink('Erklärung zur Barrierefreiheit', 'https://a.example/x')).toBe(true);
    expect(isStatementLink('Accessibility tools', 'https://a.example/tools')).toBe(false);
  });

  it('reads dates in the usual formats and languages', () => {
    expect(firstDate('on 2024-09-14.')).toBe('2024-09-14');
    expect(firstDate('on 14/09/2024.')).toBe('2024-09-14');
    expect(firstDate('on 09/14/2024.')).toBe('2024-09-14');
    expect(firstDate('on 14 September 2024.')).toBe('2024-09-14');
    expect(firstDate('on 14th of September, 2024.')).toBe('2024-09-14');
    expect(firstDate('on September 14, 2024.')).toBe('2024-09-14');
    expect(firstDate('em 14 de setembro de 2024.')).toBe('2024-09-14');
    expect(firstDate('am 14. März 2024.')).toBe('2024-03-14');
    expect(firstDate('on 31 February 2024.')).toBeUndefined();
    expect(firstDate('no date here')).toBeUndefined();
  });

  it('finds the items of the GOV.UK sample statement', () => {
    const facts = analyseStatement(
      'This website is partially compliant with the Web Content Accessibility Guidelines version 2.2 AA standard. ' +
        'Non-accessible content. Feedback and contact information: email web@example.org. ' +
        'Enforcement procedure: the Equality and Human Rights Commission (EHRC). ' +
        'This statement was prepared on 3 March 2023. It was last reviewed on 14 September 2024. ' +
        'Tested by a third party.',
    );
    expect(facts.compliance).toBe('partially');
    expect(facts.wcagVersion).toBe('2.2');
    expect(facts.prepared).toBe('2023-03-03');
    expect(facts.reviewed).toBe('2024-09-14');
    expect(facts.contacts).toBe(1);
    for (const item of [
      'compliance',
      'standard',
      'nonAccessible',
      'feedback',
      'enforcement',
      'method',
    ] as const) {
      expect(facts.items[item], item).toBeDefined();
    }
    expect(facts.items.disproportionateBurden).toBeUndefined();
  });

  it('finds the items of a Portuguese statement following the EU model', () => {
    const facts = analyseStatement(
      'O sítio está parcialmente conforme com o Decreto-Lei n.º 83/2018. Conteúdos não acessíveis. ' +
        'Esta declaração foi preparada em 5 de março de 2024, por autoavaliação. ' +
        'Comentários e contactos: acessibilidade@exemplo.pt.',
    );
    expect(facts.compliance).toBe('partially');
    expect(facts.items.standard).toBeDefined();
    expect(facts.items.nonAccessible).toBeDefined();
    expect(facts.prepared).toBe('2024-03-05');
    expect(facts.items.method).toBeDefined();
    expect(facts.items.enforcement).toBeUndefined();
  });

  it('counts email addresses and phone numbers, quickly on any text', () => {
    expect(countContacts('Email web@example.org or call 020 7946 0000, or +351 21 123 4567.')).toBe(
      3,
    );
    expect(countContacts('Prepared on 14/09/2024. Version 2.2.')).toBe(0);
    const start = Date.now();
    countContacts(`${'a'.repeat(200_000)}@${'-'.repeat(200_000)}`);
    countContacts('1 '.repeat(200_000));
    expect(Date.now() - start).toBeLessThan(1000);
  });

  it('finds nothing in a placeholder', () => {
    const facts = analyseStatement(
      'This is a placeholder statement, used to test statement detection.',
    );
    expect(facts.items).toEqual({});
    expect(facts.compliance).toBeUndefined();
  });
});
