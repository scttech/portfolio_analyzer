import { describe, expect, it } from 'vitest';
import { alphaRequests, items, needs } from './fetchAll';
import type { Holding, Portfolio } from './types';

const now = new Date('2026-12-25T00:00:00Z');
const h = (symbol: string, more: Partial<Holding> = {}): Holding => ({ id: symbol, symbol, shares: 10, price: 100, ...more });
const portfolio = (kind: Portfolio['kind'], holdings: Holding[]): Portfolio => ({ id: kind, name: kind, kind, holdings, updatedAt: '' });

describe('fetch everything', () => {
  it('lists each symbol once, current and largest first, without cash', () => {
    const list = items([
      portfolio('potential', [h('BIG', { shares: 100 }), h('VTI')]),
      portfolio('current', [h('AAPL'), h('VTI', { shares: 20, price: undefined }), h('SPAXX', { cash: true })]),
    ]);
    expect(list.map((i) => i.symbol)).toEqual(['VTI', 'AAPL', 'BIG']);
    expect(list[0]).toEqual({ symbol: 'VTI', stock: false, paysNothing: false, unpriced: true, unclassified: false });
  });

  it('asks funds for their holdings and paying stocks for payouts', () => {
    const list = items([portfolio('current', [h('VTI'), h('AAPL'), h('BRK.B', { annualDividend: 0 })])]);
    const result = needs(list, {}, now);
    expect(result.profile).toEqual(['VTI']);
    expect(result.earnings).toEqual(['AAPL']);
    expect(result.weeks).toContain('VTI');
    expect(result.weeks).toHaveLength(3);
    // Three prices, three histories, one fund, one payout.
    expect(alphaRequests(list, {}, now)).toBe(8);
  });

  it('wants nothing that is fresh, or price history Massive does not have', () => {
    const at = now.toISOString();
    const list = items([portfolio('current', [h('VTI')])]);
    const cache = { VTI: { priceFetchedAt: at, payments: [], dividendsFetchedAt: at, longHistory: true, adjusted: true, profileFetchedAt: at, massiveMissing: true } };
    expect(needs(list, cache, now)).toEqual({ details: [], price: [], dividends: [], profile: [], earnings: [], weeks: [] });
    expect(alphaRequests(list, cache, now)).toBe(0);
  });
});
