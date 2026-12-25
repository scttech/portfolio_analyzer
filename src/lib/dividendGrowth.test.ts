import { describe, expect, it } from 'vitest';
import { historyStart, splitAdjust, type Payment } from './alphaVantage';
import { dividendRecord, needsSplits, verdict } from './dividendGrowth';
import { lookupDividends } from './dividendLookup';
import { mergeCaches, readBackupCache, type MarketCache, type MarketEntry } from './market';

const now = new Date('2026-12-24T12:00:00Z');

const quarterly = (amount: (year: number, quarter: number) => number, from = 2015, to = 2026): Payment[] => {
  const out: Payment[] = [];
  for (let y = from; y <= to; y++) {
    ['03', '06', '09', '12'].forEach((m, q) => out.push({ exDate: `${y}-${m}-10`, amount: amount(y, q) }));
  }
  return out;
};
const entry = (payments: Payment[], more: MarketEntry = {}): MarketEntry => ({
  payments,
  longHistory: true,
  dividendsFetchedAt: now.toISOString(),
  ...more,
});

describe('dividend growth', () => {
  it('measures growth over complete years', () => {
    const r = dividendRecord(entry(quarterly((y) => 1.1 ** (y - 2015))), now)!;
    expect(r.years[0].year).toBe(2016); // the first year in the data is dropped
    expect(r.years.at(-1)!.year).toBe(2025);
    expect(r.growth[1]).toBeCloseTo(0.1);
    expect(r.growth[5]).toBeCloseTo(0.1);
    expect(r.growth[10]).toBeUndefined();
    expect(verdict(r)).toBe('steady');
  });

  it('can measure ten years from the history it keeps', () => {
    const from = Number(historyStart(now).slice(0, 4));
    expect(dividendRecord(entry(quarterly(() => 1, from)), now)!.growth[10]).toBeCloseTo(0);
  });

  it('flags old and recent cuts', () => {
    const checked = { splits: [], splitsFetchedAt: now.toISOString() };
    const old = dividendRecord(entry(quarterly((y) => (y === 2020 ? 0.5 : 1)), checked), now)!;
    expect(old.cuts).toEqual([2020]);
    expect(verdict(old)).toBe('cut');

    const recent = dividendRecord(entry(quarterly((y, q) => (y === 2026 && q > 1 ? 0.6 : 1)), checked), now)!;
    expect(recent.recentFall).toBeCloseTo(-0.4);
    expect(verdict(recent)).toBe('falling');
  });

  it('notices payments that stopped', () => {
    const stopped = quarterly(() => 1).filter((p) => p.exDate < '2026-04-01');
    const r = dividendRecord(entry(stopped), now)!;
    expect(r.recentFall).toBe(-1);
    expect(verdict(r)).toBe('falling');
  });

  it('does not call a payment moving across New Year a cut', () => {
    const payments = quarterly(() => 1).map((p) => (p.exDate === '2021-12-10' ? { ...p, exDate: '2022-01-03' } : p));
    expect(dividendRecord(entry(payments), now)!.cuts).toEqual([]);
  });

  it('counts a skipped payment as a cut', () => {
    const payments = quarterly(() => 1).filter((p) => p.exDate !== '2020-06-10' && p.exDate !== '2020-09-10');
    expect(dividendRecord(entry(payments), now)!.cuts).toEqual([2020]);
  });

  it('waits for split history before judging a sharp drop', () => {
    // 3-for-1 in October 2024: later payments are a third as large.
    const payments = quarterly((y, q) => (y > 2024 || (y === 2024 && q === 3) ? 1 : 3));
    expect(needsSplits(entry(payments), now)).toBe(true);
    expect(dividendRecord(entry(payments), now)).toBeUndefined();

    const checked = entry(payments, { splits: [{ date: '2024-10-11', factor: 3 }], splitsFetchedAt: now.toISOString() });
    const r = dividendRecord(checked, now)!;
    expect(r.cuts).toEqual([]);
    expect(r.growth[5]).toBeCloseTo(0);
    expect(splitAdjust(payments, checked.splits, now)[0].amount).toBeCloseTo(1);
  });

  it('asks for splits only when payments jump, and keeps them in a backup', async () => {
    const sent: string[] = [];
    const send = async (fn: string, symbol: string) => {
      sent.push(`${symbol} ${fn}`);
      if (fn === 'SPLITS') return { data: [{ effective_date: '2024-10-11', split_factor: '3.0000' }] };
      const amounts = symbol === 'SPLIT' ? ['3', '1'] : ['1', '1'];
      return {
        data: [
          { ex_dividend_date: '2024-09-10', amount: amounts[0] },
          { ex_dividend_date: '2024-12-10', amount: amounts[1] },
        ],
      };
    };
    let cache: MarketCache = {};
    await lookupDividends(['FLAT', 'SPLIT'], 'k', cache, (next) => (cache = next), { send, gapMs: 0 });
    expect(sent).toEqual(['FLAT DIVIDENDS', 'SPLIT DIVIDENDS', 'SPLIT SPLITS']);
    expect(mergeCaches({}, readBackupCache(JSON.stringify({ market: cache })))).toEqual(cache);

    await lookupDividends(['FLAT', 'SPLIT'], 'k', cache, () => {}, { send, gapMs: 0 });
    expect(sent).toHaveLength(3);
  });
});
