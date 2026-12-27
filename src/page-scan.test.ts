import { describe, expect, it } from 'vitest';

import { FirstPageGate } from './page-scan.js';

describe('FirstPageGate', () => {
  it('lets the first page through first, even when a later page arrives sooner', async () => {
    const gate = new FirstPageGate();
    const order: number[] = [];
    const second = gate.enter(2).then((t) => {
      order.push(2);
      return t;
    });
    await Promise.resolve();
    const first = await gate.enter(1);
    order.push(1);
    expect(first.first).toBe(true);
    first.done(true);
    const later = await second;
    expect(order).toEqual([1, 2]);
    expect(later.first).toBe(false);
  });

  it('passes the turn to the next page when a page does not settle the gate', async () => {
    const gate = new FirstPageGate();
    const second = gate.enter(2);
    const third = gate.enter(3);
    const first = await gate.enter(1);
    first.done(false);
    const t2 = await second;
    expect(t2.first).toBe(true);
    t2.done(true);
    expect((await third).first).toBe(false);
    expect((await gate.enter(4)).first).toBe(false);
  });
});
