import { describe, expect, it } from 'vitest';

import { statementResult } from './statement.js';
import type { PageInventory, PageResult } from './types.js';

const inventory = (links: { name: string; href: string }[]): PageInventory =>
  ({
    pageLang: 'en',
    links: links.map((l) => ({ ...l, selector: 'a', newWindow: false })),
  }) as unknown as PageInventory;

const page = (
  number: number,
  url: string,
  links: { name: string; href: string }[],
): PageResult => ({
  number,
  url,
  reasons: number === 1 ? ['home page'] : ['random sample'],
  status: 'scanned',
  failures: 0,
  needsReview: 0,
  states: [
    {
      state: 'desktop',
      status: 'scanned',
      scannedAt: '2026-12-28T00:00:00.000Z',
      failures: 0,
      needsReview: 0,
      inventory: inventory(links),
    },
  ],
});

describe('statementResult', () => {
  it('says when no statement or link to one was found, and whether a standard asks for one', () => {
    const r = statementResult([page(1, 'https://a.example/', [])], [], '2026-12-28T00:00:00.000Z');
    expect(r).toMatchObject({ required: false, pages: [], links: [], linkedFromHome: false });
    expect(r.notes[0]).toMatch(/^No accessibility statement was found/);
  });

  it('says when the statement is linked but not in the sample, and which pages lack the link', () => {
    const link = { name: 'Accessibility', href: 'https://a.example/accessibility#top' };
    const r = statementResult(
      [page(1, 'https://a.example/', [link]), page(2, 'https://a.example/b', [])],
      [],
      '2026-12-28T00:00:00.000Z',
    );
    expect(r.links).toEqual([
      { href: 'https://a.example/accessibility', name: 'Accessibility', pages: [1] },
    ]);
    expect(r.linkedFromHome).toBe(true);
    expect(r.pagesWithoutLink).toEqual([2]);
    expect(r.notes[0]).toMatch(/is not in the sample/);
  });
});
