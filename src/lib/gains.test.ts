import { describe, expect, it } from 'vitest';
import { holding } from '../test/render';
import { concentration, incomeLost } from './concentration';
import { gains } from './gains';

describe('gain and loss', () => {
  const list = [
    holding('KO', 10, 60, 2, { costPerShare: 40 }),
    holding('DOWN', 5, 8, undefined, { costPerShare: 10 }),
    holding('FREE', 1, 5, 1, { costPerShare: 0 }),
    holding('NOCOST', 1, 5, 1),
    holding('NOPRICE', 1, undefined, 1, { costPerShare: 3 }),
    holding('SPAXX', 100, 1, 0.04, { cash: true }),
  ];

  it('compares each holding with what was paid', () => {
    const { rows, noCost, noPrice } = gains(list);
    expect(rows[0]).toMatchObject({ cost: 400, value: 600, gain: 200, change: 0.5, income: 20, yieldOnCost: 0.05 });
    expect(rows[1]).toMatchObject({ gain: -10, change: -0.2, income: undefined, yieldOnCost: undefined });
    expect(rows[2]).toMatchObject({ change: undefined, yieldOnCost: undefined, yieldNow: 0.2 });
    expect([noCost, noPrice]).toEqual([['NOCOST'], ['NOPRICE']]);
  });

  it('totals yields over the same holdings on both sides', () => {
    const { total } = gains(list);
    expect(total).toMatchObject({ cost: 450, value: 645, gain: 195, income: 21 });
    expect(total.yieldOnCost).toBeCloseTo(21 / 400);
    expect(total.yieldNow).toBeCloseTo(21 / 605);
    expect(gains([]).total.change).toBeUndefined();
  });
});

describe('income concentration', () => {
  const list = [holding('A', 10, 10, 1), holding('B', 10, 30, 6), holding('C', 10, undefined, 3), holding('D', 1, 10, 0), holding('E', 1, 10)];

  it('ranks payers and counts how many make half', () => {
    const result = concentration(list);
    expect(result.sources.map((s) => [s.symbol, s.share])).toEqual([['B', 0.6], ['C', 0.3], ['A', 0.1]]);
    expect(result).toMatchObject({ income: 100, forHalf: 1, unknown: ['E'] });
    expect(result.sources[1].weight).toBeUndefined();
    expect(incomeLost(result.sources, 2, 0.5)).toBe(45);
    expect(concentration([holding('A', 1, 1, 1), holding('B', 1, 1, 1)]).forHalf).toBe(1);
    expect(concentration([]).forHalf).toBe(0);
  });
});
