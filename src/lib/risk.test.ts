import { describe, expect, it } from 'vitest';
import type { History } from './alphaVantage';
import { analyze, correlation, pairs, stats, weeklyReturns } from './risk';

const week = (i: number) => new Date(Date.UTC(2025, 0, 5 + i * 7)).toISOString().slice(0, 10);
const series = (n: number, f: (i: number) => number) => new Map(Array.from({ length: n }, (_, i) => [week(i), f(i)]));
const wave = (i: number) => (i % 2 ? 0.02 : -0.01);

describe('risk', () => {
  it('counts dividends in the week they went ex', () => {
    const closes: History = [[week(0), 100], [week(1), 99], [week(2), 99]];
    const returns = weeklyReturns(closes, [{ exDate: '2025-01-15', amount: 1 }]);
    expect([...returns.values()]).toEqual([0, 0]);
  });

  it('finds the deepest fall from a high', () => {
    const s = stats([0.1, -0.2, -0.25, 0.5], [0, 1, 2, 3].map(week));
    expect(s.drop).toBeCloseTo(-0.4);
    expect([s.dropFrom, s.dropTo]).toEqual([week(0), week(2)]);
    expect(s.total).toBeCloseTo(-0.01);
  });

  it('measures how alike two series are', () => {
    expect(correlation([1, 2, 3], [2, 4, 6])).toBeCloseTo(1);
    expect(correlation([1, 2, 3], [3, 2, 1])).toBeCloseTo(-1);
    expect(correlation([1, 2, 3], [5, 5, 5])).toBeUndefined();
  });

  it('weights holdings, lets cash calm them and leaves out the too new', () => {
    const market = series(60, wave);
    const result = analyze(
      [
        { symbol: 'A', value: 500, returns: series(60, wave) },
        { symbol: 'CASH', value: 500, returns: 0 },
        { symbol: 'NEW', value: 100, returns: series(10, wave) },
      ],
      market,
    )!;
    expect(result.leftOut).toEqual(['NEW']);
    expect(result.weeks).toHaveLength(60);
    expect(result.portfolio.beta).toBeCloseTo(0.5);
    expect(result.portfolio.stats.swing).toBeCloseTo(result.market.stats.swing / 2);
    expect(result.holdings.map((h) => Math.round(h.contribution * 100))).toEqual([100, 0]);
    expect(pairs(result.series)).toEqual([]);
  });

  it('says nothing without a year of history', () => {
    expect(analyze([{ symbol: 'A', value: 1, returns: series(20, wave) }], series(60, wave))).toBeUndefined();
  });
});
