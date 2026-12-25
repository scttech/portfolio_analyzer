import { describe, expect, it } from 'vitest';
import type { FundProfile } from './alphaVantage';
import { duplicates, exposure, fees, fundsToFetch, lookupProfiles, positions } from './lookThrough';
import type { MarketCache } from './market';
import type { Holding } from './types';

const h = (symbol: string, value: number, more: Partial<Holding> = {}): Holding => ({ id: symbol, symbol, shares: value / 10, price: 10, ...more });
const profile = (expenseRatio: number, holdings: FundProfile['holdings']): FundProfile => ({ expenseRatio, sectors: [], holdings });

const holdings = [
  h('VTI', 1000),
  h('QQQ', 500),
  h('AAPL', 100),
  h('BRK.B', 50),
  { id: 'c', symbol: 'SPAXX', shares: 200, cash: true },
  h('FXAIX', 300),
];
const cache: MarketCache = {
  VTI: { profile: profile(0.0003, [['AAPL', 0.4, 'APPLE'], ['BRK-B', 0.1, 'BERKSHIRE']]) },
  QQQ: { profile: profile(0.0018, [['AAPL', 0.6, 'APPLE']]) },
  FXAIX: { profile: null },
};

describe('look-through', () => {
  const { positions: list } = positions(holdings, cache);

  it('adds direct and fund exposure for each company', () => {
    const e = exposure(list);
    expect(e.total).toBe(2150);
    expect(e.companies[0]).toMatchObject({ symbol: 'AAPL', total: 800, direct: 100 });
    expect(e.companies[0].funds).toEqual([{ symbol: 'VTI', amount: 400 }, { symbol: 'QQQ', amount: 300 }]);
    expect(e.companies[1]).toMatchObject({ symbol: 'BRK-B', total: 150, direct: 50 });
    expect([e.stocks, e.throughFunds, e.other, e.cash, e.unknown]).toEqual([150, 800, 700, 200, 300]);
  });

  it('totals fees and names funds without a ratio', () => {
    const f = fees(list);
    expect(f.cost).toBeCloseTo(0.3 + 0.9);
    expect(f.averageRatio).toBeCloseTo(1.2 / 1500);
    expect(f.rows[0].symbol).toBe('QQQ');
    expect(f.unknown).toEqual(['FXAIX']);
  });

  it('lists funds that largely overlap', () => {
    expect(duplicates(list).map((x) => [x.a.symbol, x.b.symbol, x.weight])).toEqual([['VTI', 'QQQ', 0.4]]);
    expect(duplicates(list, 0.5)).toEqual([]);
  });

  it('asks only for funds not yet looked up', async () => {
    const empty = positions(holdings, {}).positions;
    expect(fundsToFetch(empty, {})).toEqual(['VTI', 'QQQ', 'FXAIX']);
    let saved: MarketCache = {};
    const send = async () => ({});
    await lookupProfiles(['VTI', 'QQQ'], 'k', saved, (next) => (saved = next), { send, gapMs: 0, maxRequests: 1 });
    expect(Object.keys(saved)).toEqual(['VTI']);
    expect(fundsToFetch(positions(holdings, saved).positions, saved)).toEqual(['QQQ', 'FXAIX']);
  });
});
