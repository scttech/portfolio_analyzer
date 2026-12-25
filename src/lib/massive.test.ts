import { describe, expect, it } from 'vitest';
import { dividendRecord } from './dividendGrowth';
import { applyMarket, mergeCaches, paymentsOf, readBackupCache, type MarketCache } from './market';
import { latestCloses, massiveRefresh, type Get } from './massive';

const now = new Date('2026-12-25T15:00:00Z'); // a holiday, refused as "today"
const row = (ticker: string, day: string, amount: number, more = {}) => ({ ticker, ex_dividend_date: day, cash_amount: amount * 3, split_adjusted_cash_amount: amount, ...more });

function fake() {
  const urls: string[] = [];
  const get: Get = async (url) => {
    urls.push(url);
    if (url.includes('/2026-12-25')) return { status: 403, json: { status: 'NOT_AUTHORIZED' } };
    if (url.includes('grouped')) return { status: 200, json: { results: [{ T: 'SCHD', c: 34 }, { T: 'BRK.B', c: 580 }] } };
    if (url.includes('cursor')) return { status: 200, json: { results: [row('SCHD', '2026-09-23', 0.25)] } };
    return {
      status: 200,
      json: {
        results: [row('SCHD', '2019-03-20', 0.2), row('SCHD', '2026-03-25', 0.25), row('SCHD', '2026-06-24', 9, { distribution_type: 'special' })],
        next_url: 'https://api.massive.com/stocks/v1/dividends?cursor=abc',
      },
    };
  };
  return { get, urls };
}

describe('Massive', () => {
  it('steps back to the last day it may give', async () => {
    const { get, urls } = fake();
    expect((await latestCloses(get, now)).day).toBe('2026-12-24');
    expect(urls).toHaveLength(2);
  });

  it('updates listed symbols and marks the rest', async () => {
    const { get, urls } = fake();
    let cache: MarketCache = {};
    await massiveRefresh(['SCHD', 'BRK-B', 'FXAIX'], cache, (next) => (cache = next), get, now);

    expect(cache.SCHD).toMatchObject({ price: 34, priceAsOf: '2026-12-24', adjusted: true, longHistory: true });
    expect(cache['BRK-B'].price).toBe(580);
    expect(cache.FXAIX).toEqual({ massiveMissing: true });
    // One close request refused, one answered, then two pages of dividends.
    expect(urls).toHaveLength(4);
    expect(urls[2]).toContain('ticker.any_of=SCHD%2CBRK.B');

    // Already split-adjusted, and the one-time payment is left out.
    expect(paymentsOf(cache.SCHD, now)!.map((p) => p.amount)).toEqual([0.2, 0.25, 0.25]);
    expect(applyMarket({ id: '1', symbol: 'SCHD', shares: 1 }, cache.SCHD, now).annualDividend).toBe(0.5);
    expect(dividendRecord(cache.SCHD, now)).toBeDefined();
    expect(mergeCaches({}, readBackupCache(JSON.stringify({ market: cache })))).toEqual(cache);
  });
});
