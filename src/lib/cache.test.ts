// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { loadCache, mergeCaches, saveCache, type MarketCache, type MarketEntry } from './market';

/** Every kind of lookup, each with the time it was fetched. */
const entry = (at: string, n: number): MarketEntry => ({
  price: n,
  priceAsOf: at,
  priceFetchedAt: at,
  payments: [{ exDate: at, amount: n }],
  dividendsFetchedAt: at,
  longHistory: true,
  adjusted: n > 1 ? true : undefined,
  splits: [{ date: at, factor: n }],
  splitsFetchedAt: at,
  profile: { expenseRatio: n, sectors: [], holdings: [] },
  profileFetchedAt: at,
  history: [[at, n]],
  historyFetchedAt: at,
  weeks: [[at, n]],
  weeksFetchedAt: at,
  earnings: { eps: n },
  earningsFetchedAt: at,
});

describe('merging lookups', () => {
  const older = { A: entry('2026-01-01', 1) };
  const newer = { A: entry('2026-02-01', 2) };

  it('takes each newer lookup, whichever side it is on', () => {
    expect(mergeCaches(older, newer)).toEqual(newer);
    expect(mergeCaches(newer, older)).toEqual(newer);
  });

  it('keeps what only one side has, and leaves both sides alone', () => {
    const a: MarketCache = { A: { price: 1, priceFetchedAt: '2026-01-01' } };
    const b: MarketCache = { A: { earnings: null, earningsFetchedAt: '2026-01-01', massiveMissing: true }, B: {} };
    expect(mergeCaches(a, b).A).toEqual({ ...a.A, ...b.A });
    expect(a.A).toEqual({ price: 1, priceFetchedAt: '2026-01-01' });
  });
});

describe('saved lookups', () => {
  it('reads what was last saved, by any means', () => {
    expect(loadCache()).toEqual({});
    saveCache({ A: { price: 1 } });
    expect(loadCache().A.price).toBe(1);
    localStorage.setItem('portfolio-analyzer:market', '{"A":{"price":2}}');
    expect(loadCache().A.price).toBe(2);
    localStorage.setItem('portfolio-analyzer:market', 'not json');
    expect(loadCache()).toEqual({});
    localStorage.clear();
    expect(loadCache()).toEqual({});
  });
});

describe('reading saved lookups', () => {
  it('parses them again only once they change', () => {
    saveCache({ A: { price: 1 } });
    const first = loadCache();
    expect(loadCache()).toBe(first);
    saveCache({ A: { price: 2 } });
    expect(loadCache()).not.toBe(first);
  });
});
