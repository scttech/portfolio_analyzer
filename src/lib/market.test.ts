import { describe, expect, it } from 'vitest';
import { apiSymbol, ApiError, checkResponse, LimitError, readDividends, readQuote, trailingAnnual } from './alphaVantage';
import { applyMarket, mergeCaches, plan, readBackupCache, refresh, type MarketCache } from './market';
import { mergeHolding } from './portfolio';

const now = new Date('2026-12-24T12:00:00Z');
const quote = { 'Global Quote': { '05. price': '280.0800', '07. latest trading day': '2026-12-23' } };
const dividends = {
  data: [
    { ex_dividend_date: '2099-01-01', payment_date: 'None', amount: '9' },
    { ex_dividend_date: '2026-11-10', payment_date: '2026-12-10', amount: '1.69' },
    { ex_dividend_date: '2025-01-10', payment_date: 'None', amount: '1.67' },
  ],
};

describe('Alpha Vantage responses', () => {
  it('reads quotes and dividends', () => {
    expect(readQuote(quote)).toEqual({ price: 280.08, asOf: '2026-12-23' });
    expect(readQuote({ 'Global Quote': {} })).toBeUndefined();
    expect(readDividends(dividends)).toHaveLength(3);
  });
  it('totals only past-year, already ex-dividend payments', () => {
    expect(trailingAnnual(readDividends(dividends), now)).toBe(1.69);
  });
  it('tells limits from other errors and hides the key', () => {
    expect(() => checkResponse({ Information: 'Our standard API rate limit is 25 requests per day.' }, 'K')).toThrow(
      LimitError,
    );
    expect(() => checkResponse({ Information: 'Bad key SECRET' }, 'SECRET')).toThrow(/Bad key \(your key\)/);
    expect(() => checkResponse({ 'Error Message': 'Invalid API call.' }, 'K')).toThrow(ApiError);
  });
  it('converts share class symbols', () => {
    expect(apiSymbol('BRK.B')).toBe('BRK-B');
  });
});

describe('market lookup', () => {
  const holding = { id: '1', symbol: 'IBM', shares: 1 };

  it('skips typed values and fresh cache entries', () => {
    const cache: MarketCache = { IBM: { priceFetchedAt: now.toISOString() } };
    expect(plan([holding], cache, now)).toEqual([{ symbol: 'IBM', needPrice: false, needDividends: true }]);
    expect(plan([{ ...holding, priceManual: true, dividendManual: true }], {}, now)).toEqual([]);
  });
  it('spends requests on dividends before re-pricing imported holdings', () => {
    const imported = [
      { id: '1', symbol: 'AAA', shares: 1, price: 10 },
      { id: '2', symbol: 'BBB', shares: 1, price: 10, priceAsOf: '2026-12-24' },
    ];
    const jobs = plan(imported, {}, now);
    expect(jobs.slice(0, 2).every((j) => j.needDividends && !j.needPrice)).toBe(true);
    expect(jobs.slice(2)).toEqual([{ symbol: 'AAA', needPrice: true, needDividends: false }]);
  });
  it('stops at the request budget', async () => {
    let calls = 0;
    const jobs = ['A', 'B', 'C'].map((symbol) => ({ symbol, needPrice: false, needDividends: true }));
    const send = async () => ({ data: [] });
    await refresh(jobs, 'K', {}, () => {}, { send, gapMs: 0, maxRequests: 2, onRequest: () => calls++ });
    expect(calls).toBe(2);
  });
  it('keeps a newer imported price over an older cached one', () => {
    const h = { ...holding, price: 300, priceAsOf: '2026-12-24' };
    expect(applyMarket(h, { price: 280, priceAsOf: '2026-12-01' }, now).price).toBe(300);
  });
  it('never overwrites typed values', () => {
    const h = applyMarket({ ...holding, price: 5, priceManual: true }, { price: 280, payments: [] }, now);
    expect(h).toMatchObject({ price: 5, annualDividend: 0 });
  });
  it('keeps the typed flag when an import has no new value', () => {
    const typed = { ...holding, price: 5, priceManual: true };
    expect(mergeHolding(typed, holding)).toMatchObject({ price: 5, priceManual: true });
    expect(mergeHolding(typed, { ...holding, price: 7 }).priceManual).toBeUndefined();
  });
  it('keeps what arrived before the limit, and retries once', async () => {
    let calls = 0;
    let cache: MarketCache = {};
    const send = async () => {
      if (++calls > 1) throw new LimitError('limit');
      return quote;
    };
    const jobs = [{ symbol: 'IBM', needPrice: true, needDividends: true }];
    await expect(refresh(jobs, 'K', {}, (c) => (cache = c), { send, gapMs: 0 })).rejects.toThrow(LimitError);
    expect(calls).toBe(3);
    expect(cache.IBM.price).toBe(280.08);
  });
  it('does not record a zero dividend for an unknown symbol', async () => {
    let updates = 0;
    const jobs = [{ symbol: 'NOPE', needPrice: true, needDividends: true }];
    const result = await refresh(jobs, 'K', {}, () => updates++, { send: async () => ({ 'Global Quote': {} }), gapMs: 0 });
    expect(result.unknown).toEqual(['NOPE']);
    expect(updates).toBe(0);
  });
});

describe('lookup history in backups', () => {
  const entry = { price: 10, priceFetchedAt: '2026-12-01', payments: [{ exDate: '2026-11-01', amount: 1 }], dividendsFetchedAt: '2026-12-01' };

  it('round-trips, and accepts older backups without it', () => {
    expect(readBackupCache(JSON.stringify({ version: 1, market: { AAA: entry } })).AAA).toMatchObject(entry);
    expect(readBackupCache('{"version":1}')).toEqual({});
  });
  it('drops damaged entries', () => {
    expect(readBackupCache('{"market":{"A":5,"B":{"payments":[null,{"amount":"x"}]}}}')).toEqual({ B: { payments: [] } });
  });
  it('keeps the newer of each', () => {
    const older = { AAA: { ...entry, price: 9, priceFetchedAt: '2026-11-01' } };
    expect(mergeCaches({ AAA: entry }, older).AAA.price).toBe(10);
    expect(mergeCaches(older, { AAA: entry }).AAA.price).toBe(10);
  });
});
