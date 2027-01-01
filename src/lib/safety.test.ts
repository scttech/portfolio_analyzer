import { describe, expect, it } from 'vitest';
import type { MarketEntry } from './market';
import { safety } from './safety';

const now = new Date('2026-12-25T00:00:00Z');
const history = (amount: (year: number) => number, from = 2018, more: Partial<MarketEntry> = {}): MarketEntry => ({
  longHistory: true,
  adjusted: true,
  dividendsFetchedAt: now.toISOString(),
  payments: Array.from({ length: 2026 - from + 1 }, (_, i) => from + i).flatMap((y) =>
    ['03', '06', '09', '12'].map((m) => ({ exDate: `${y}-${m}-10`, amount: amount(y) })),
  ),
  ...more,
});

describe('safety', () => {
  it('finds nothing wrong with a steady raiser', () => {
    const result = safety(history((y) => 1 + (y - 2018) * 0.1), 200, now)!;
    expect(result.level).toBe('ok');
    expect(result.concerns).toEqual([]);
    expect(result.strengths).toEqual(['No cuts in 7 years.', 'Paid more each year for 6 years.']);
  });

  it('warns about a recent cut, once for each way of seeing it', () => {
    const result = safety(history((y) => (y >= 2025 ? 0.5 : 1)), 100, now)!;
    expect(result.level).toBe('warning');
    // Warnings come before the longer view.
    expect(result.concerns).toEqual([
      'Paid 50% less in 2025 than the year before.',
      'Pays less per share than it did five years earlier.',
    ]);
  });

  it('flags a high yield, a fallen price and an old cut', () => {
    const weeks: [string, number][] = [['2026-06-07', 100], ['2026-12-20', 70]];
    const result = safety(history((y) => (y === 2021 ? 1 : 2), 2018, { weeks }), 70, now)!;
    expect(result.level).toBe('watch');
    expect(result.concerns).toEqual([
      'Cut before, in 2021.',
      'Yields 11.4%. Payouts that high are often hard to keep up.',
      'The price is 30% below its high of the past year, which lifts the yield.',
    ]);
  });

  it('ignores a price too old to trust', () => {
    const weeks: [string, number][] = [['2025-06-01', 100], ['2025-12-07', 70]];
    expect(safety(history(() => 1, 2018, { weeks }), 100, now)!.level).toBe('ok');
  });

  it('weighs the payout ratio, except for property trusts', () => {
    const paying = (eps: number, sector = 'UTILITIES') =>
      safety(history(() => 0.25, 2018, { earnings: { eps, dividend: 1, sector } }), 100, now)!;
    expect(paying(2)).toMatchObject({ level: 'ok', strengths: expect.arrayContaining(['Pays out 50% of earnings.']) });
    expect(paying(1.25).level).toBe('watch');
    expect(paying(0.5)).toMatchObject({ level: 'warning', concerns: ['Pays out 200% of earnings, more than it made.'] });
    expect(paying(-1).level).toBe('warning');
    expect(paying(0.5, 'REAL ESTATE').level).toBe('ok');
  });

  it('does not judge a short record, and says nothing without payments', () => {
    expect(safety(history(() => 1, 2024), 100, now)!.level).toBe('unknown');
    expect(safety({ longHistory: true, adjusted: true, payments: [] }, 100, now)).toBeUndefined();
    expect(safety(undefined, 100, now)).toBeUndefined();
  });
});

describe('just after New Year', () => {
  const january = new Date('2027-01-01T12:00:00Z');
  const paidOn = (exDate: string) => ({ payments: [{ exDate, amount: 1 }], adjusted: true, longHistory: true, earnings: { eps: -1, dividend: 1 } });

  it('still judges a payer whose history began last year', () => {
    expect(safety(paidOn('2026-12-02'), 50, january)?.level).toBe('warning');
  });

  it('says nothing about one that last paid long ago', () => {
    expect(safety(paidOn('2019-03-01'), 50, january)).toBeUndefined();
  });
});
