import { describe, expect, it } from 'vitest';
import { changes, monthRows, recordHistory, removeMonth, snapshot } from './history';
import { parseData } from './storage';
import type { AppData, Holding, Portfolio, Snapshot } from './types';

const holding = (symbol: string, shares: number, annualDividend?: number, price: number | undefined = 10): Holding => ({
  id: symbol,
  symbol,
  shares,
  price,
  annualDividend,
});
const portfolio = (id: string, holdings: Holding[], more: Partial<Portfolio> = {}): Portfolio => ({
  id,
  name: id,
  kind: 'current',
  updatedAt: '',
  holdings,
  ...more,
});
const app = (...portfolios: Portfolio[]): AppData => ({ version: 1, portfolios });
const entry = (date: string, ...holdings: Snapshot['holdings']): Snapshot => ({ date, value: 100, holdings });

describe('recording history', () => {
  it('keeps one entry a month, the latest figures winning', () => {
    let data = recordHistory(app(portfolio('a', [holding('KO', 10, 2)])), '2026-01-05');
    expect(data.portfolios[0].history).toEqual([{ date: '2026-01-05', value: 100, holdings: [['KO', 10, 2]] }]);
    expect(recordHistory(data, '2026-01-20')).toBe(data);
    data = recordHistory(app({ ...data.portfolios[0], holdings: [holding('KO', 20, 2)] }), '2026-01-21');
    expect(data.portfolios[0].history).toMatchObject([{ date: '2026-01-21', value: 200 }]);
    data = recordHistory(data, '2026-02-01');
    expect(data.portfolios[0].history).toHaveLength(2);
    // A clock set back changes nothing.
    expect(recordHistory(data, '2025-12-01')).toBe(data);
  });

  it('records only current portfolios that hold something', () => {
    const data = app(portfolio('idea', [holding('KO', 1, 1)], { kind: 'potential' }), portfolio('empty', []));
    expect(recordHistory(data, '2026-01-05')).toBe(data);
  });

  it('notes what was not known', () => {
    const unpriced = { ...holding('A', 1), price: undefined };
    expect(snapshot([unpriced, holding('B', 1, 1)], '2026-01-01')).toEqual({
      date: '2026-01-01',
      value: 10,
      unpriced: 1,
      holdings: [['A', 1, null], ['B', 1, 1]],
    });
  });

  it('removes a month from the accounts named', () => {
    const history = [entry('2026-01-01'), entry('2026-02-01')];
    const data = removeMonth(app(portfolio('a', [], { history }), portfolio('b', [], { history })), ['a'], '2026-01');
    expect(data.portfolios.map((p) => p.history!.length)).toEqual([1, 2]);
  });
});

describe('what moved the income', () => {
  it('separates raises from buying, adding up to the whole change', () => {
    const before = entry('2026-01-01', ['KO', 10, 2], ['SOLD', 5, 1], ['NEW', 4, null]);
    const after = entry('2026-02-01', ['KO', 15, 2.2], ['BOUGHT', 10, 3], ['NEW', 4, 1]);
    const moved = changes(before, after);
    expect(moved.raised).toBeCloseTo(2); // 10 shares, 20 cents more
    expect(moved.traded).toBeCloseTo(5 * 2.2 + 30 - 5);
    expect(moved.other).toBeCloseTo(4);
    expect(moved.raised + moved.traded + moved.other).toBeCloseTo(15 * 2.2 + 30 + 4 - 25);
  });

  it('does not take a split for a cut and a purchase', () => {
    const cache = { KO: { splits: [{ date: '2026-01-15', factor: 2 }] } };
    const moved = changes(entry('2026-01-01', ['KO', 10, 2]), entry('2026-02-01', ['KO', 20, 1]), cache);
    expect(moved).toEqual({ raised: 0, traded: 0, other: 0 });
  });

  it('adds up accounts, carrying one forward and counting a new one as added', () => {
    const rows = monthRows([
      [entry('2026-01-01', ['KO', 10, 2]), entry('2026-03-01', ['KO', 10, 3])],
      [entry('2026-02-01', ['VTI', 1, 5]), entry('2026-03-01', ['VTI', 2, 5], ['X', 1, null])],
    ]);
    expect(rows.map((r) => [r.month, r.income, r.value])).toEqual([
      ['2026-01', 20, 100],
      ['2026-02', 25, 200],
      ['2026-03', 40, 200],
    ]);
    expect(rows[0].change).toBeUndefined();
    expect(rows[1].change).toMatchObject({ other: 5, raised: 0, total: 5 });
    expect(rows[2].change).toMatchObject({ raised: 10, traded: 5, total: 15 });
    expect(rows.map((r) => r.incomplete)).toEqual([false, false, true]);
  });
});

describe('saved history', () => {
  it('survives a backup, and drops only what is damaged', () => {
    const good = entry('2026-01-01', ['KO', 1, null]);
    const data = app(portfolio('a', [], { history: [good, { date: 'x' } as Snapshot] }), portfolio('b', [], { history: 'no' as never }));
    const read = parseData(JSON.stringify(data));
    expect(read.portfolios[0].history).toEqual([good]);
    expect(read.portfolios[1].history).toBeUndefined();
  });
});
