import { describe, expect, it } from 'vitest';

import { csvCell } from './csv.js';
import { mdCode, mdCodeBlock, mdLink, mdText } from './markdown.js';

describe('csvCell', () => {
  it('quotes cells with commas, quotes and line breaks', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell(undefined)).toBe('');
    expect(csvCell(3)).toBe('3');
  });

  it('stops spreadsheets from reading cells as formulas', () => {
    expect(csvCell('=HYPERLINK("http://evil")')).toBe('"\'=HYPERLINK(""http://evil"")"');
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
  });
});

describe('Markdown escaping', () => {
  it('shows text from scanned pages as written', () => {
    expect(mdText('<script>alert(1)</script>')).toBe('\\<script\\>alert(1)\\</script\\>');
    expect(mdText('# Not a heading')).toBe('\\# Not a heading');
    expect(mdText('1. Not a list')).toBe('1\\. Not a list');
    expect(mdText('[link](javascript:x)')).toBe('\\[link\\](javascript:x)');
    expect(mdText('a\n\nb')).toBe('a b');
  });

  it('uses fences longer than any backtick run in code', () => {
    expect(mdCode('a`b')).toBe('`` a`b ``');
    expect(mdCodeBlock('```\nx')).toBe('````\n```\nx\n````');
  });

  it('links only http and https URLs', () => {
    expect(mdLink('x', 'javascript:alert(1)')).toBe('x');
    expect(mdLink('x', 'https://a.example/a b')).toBe('[x](<https://a.example/a%20b>)');
  });
});
