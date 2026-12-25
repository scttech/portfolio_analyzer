import { describe, expect, it } from 'vitest';
import { readHistory, readProfile, type History } from './alphaVantage';
import { annualized, growth, lookupFunds, overlap, worstDrop } from './fundCompare';
import { mergeCaches, readBackupCache } from './market';

const months = (n: number, close: (i: number) => number, from = 2000): History =>
  Array.from({ length: n }, (_, i) => [`${from + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}-28`, close(i)]);

const profileJson = {
  net_expense_ratio: '0.0006',
  net_assets: '1000',
  inception_date: '2011-10-20',
  sectors: [{ sector: 'ENERGY', weight: '0.2' }],
  holdings: [
    { symbol: 'n/a', description: 'CASH', weight: '0.01' },
    { symbol: 'KO', description: 'COCA COLA', weight: '0.04' },
    { symbol: 'PEP', description: 'PEPSICO', weight: '0.05' },
  ],
};

describe('fund data', () => {
  it('reads a profile, dropping lines without a symbol', () => {
    const p = readProfile(profileJson)!;
    expect(p.expenseRatio).toBe(0.0006);
    expect(p.holdings.map((h) => h[0])).toEqual(['PEP', 'KO']);
    expect(readProfile({})).toBeUndefined();
  });

  it('reads adjusted closes oldest first', () => {
    const json = {
      'Monthly Adjusted Time Series': {
        '2026-02-27': { '4. close': '11', '5. adjusted close': '10.5' },
        '2026-01-30': { '4. close': '10', '5. adjusted close': '9' },
      },
    };
    expect(readHistory(json)).toEqual([['2026-01-30', 9], ['2026-02-27', 10.5]]);
  });

  it('computes yearly returns only when there is enough history', () => {
    const h = months(37, (i) => 100 * 1.1 ** (i / 12));
    expect(annualized(h, 3)).toBeCloseTo(0.1);
    expect(annualized(h, 5)).toBeUndefined();
  });

  it('starts both funds together on the months they share', () => {
    const points = growth(months(24, () => 50), months(12, (i) => 20 + i, 2001));
    expect(points).toHaveLength(12);
    expect(points[0]).toEqual({ month: '2001-01', a: 10_000, b: 10_000 });
    expect(points[11].b).toBeCloseTo(15_500);
  });

  it('finds the worst drop and the overlap', () => {
    expect(worstDrop([100, 120, 90, 130, 117])).toBeCloseTo(-0.25);
    const a = readProfile(profileJson)!;
    const b = readProfile({ holdings: [{ symbol: 'KO', weight: '0.1' }, { symbol: 'XOM', weight: '0.1' }] })!;
    expect(overlap(a, b).weight).toBeCloseTo(0.04);
  });

  it('fetches only what is missing and survives a backup round trip', async () => {
    const sent: string[] = [];
    const send = async (fn: string, symbol: string) => {
      sent.push(`${symbol} ${fn}`);
      if (fn === 'GLOBAL_QUOTE') return symbol === 'NOPE' ? {} : { 'Global Quote': { '05. price': '10', '07. latest trading day': '2026-12-23' } };
      if (fn === 'DIVIDENDS') return { data: [] };
      if (fn === 'ETF_PROFILE') return profileJson;
      return { 'Monthly Adjusted Time Series': { '2026-01-30': { '5. adjusted close': '9' } } };
    };
    let cache = {};
    const { unknown } = await lookupFunds(['SCHD', 'NOPE'], 'k', cache, (next) => (cache = next), { send, gapMs: 0 });
    expect(unknown).toEqual(['NOPE']);
    expect(sent).toHaveLength(5);

    const restored = readBackupCache(JSON.stringify({ market: cache }));
    expect(mergeCaches({}, restored)).toEqual(cache);

    await lookupFunds(['SCHD'], 'k', restored, () => {}, { send, gapMs: 0 });
    expect(sent).toHaveLength(5);
  });

  it('stops at the request limit', async () => {
    let sent = 0;
    const send = async () => {
      sent++;
      return { 'Global Quote': { '05. price': '10', '07. latest trading day': '2026-12-23' } };
    };
    await lookupFunds(['VTI', 'VOO'], 'k', {}, () => {}, { send, gapMs: 0, maxRequests: 1 });
    expect(sent).toBe(1);
  });
});
