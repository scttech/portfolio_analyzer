import { describe, expect, it } from 'vitest';
import type { MarketCache } from './market';
import { allocate, missingData, sectorName, suggestAdds } from './suggestAdds';
import type { Holding } from './types';

const holding = (symbol: string, value: number, pct: number, more: Partial<Holding> = {}): Holding => ({
  id: symbol,
  symbol,
  shares: value / 100,
  price: 100,
  annualDividend: pct,
  stock: true,
  ...more,
});
const base = [holding('LOW', 8000, 1), holding('HIGH', 1000, 6), holding('MID', 1000, 4)];

describe('suggested additions', () => {
  it('uses the highest yield for the least money', () => {
    // 180 of income on 10,000: reaching 3% takes (300 - 180) / (0.06 - 0.03).
    const r = suggestAdds(base, {}, { target: 0.03, prefer: 'yield' });
    expect(r.adds.map((a) => a.symbol)).toEqual(['HIGH']);
    expect(r.spent).toBeCloseTo(4000, 0);
    expect(r.reached).toBe(true);
  });

  it('stays inside the limit on one holding and moves to the next', () => {
    const r = suggestAdds(base, {}, { target: 0.025, prefer: 'yield', maxHolding: 0.2 });
    const whole = 10000 + r.spent;
    for (const a of r.adds) expect(a.balance / whole).toBeLessThanOrEqual(0.2 + 1e-6);
    expect(r.adds.map((a) => a.symbol).sort()).toEqual(['HIGH', 'MID']);
    expect(r.reached).toBe(true);
  });

  it('counts what funds hold toward the company and sector limits', () => {
    const cache: MarketCache = {
      HIGH: { profile: { sectors: [['ENERGY', 1]], holdings: [['XOM', 0.5, 'Exxon']] } },
      XOM: { earnings: { sector: 'ENERGY' } },
    };
    const holdings = [...base.slice(0, 2), holding('XOM', 1000, 5)].map((h) => (h.symbol === 'HIGH' ? { ...h, stock: false } : h));
    const r = suggestAdds(holdings, cache, { target: 0.03, prefer: 'yield', maxSector: 0.3 });
    const energy = (2000 + r.spent) / (10000 + r.spent);
    expect(energy).toBeLessThanOrEqual(0.3 + 1e-6);
    expect(r.reached).toBe(false);
    expect(r.blocked).toContain('the limit on one sector (Energy)');

    const company = suggestAdds(holdings, cache, { target: 0.03, prefer: 'yield', maxCompany: 0.15 });
    const xom = company.adds.reduce((s, a) => s + a.amount * (a.symbol === 'XOM' ? 1 : 0.5), 1500);
    expect(xom / (10000 + company.spent)).toBeLessThanOrEqual(0.15 + 1e-6);
  });

  it('keeps to the money available and skips what it is told to', () => {
    const r = suggestAdds(base, {}, { target: 0.03, prefer: 'yield', budget: 500, skip: new Set(['HIGH']) });
    expect(r.adds).toMatchObject([{ symbol: 'MID', amount: 500 }]);
    expect(r.reached).toBe(false);
    expect(r.blocked).toContain('the money available');
  });

  it('ranks by past swings when asked, putting those without history last', () => {
    const weeks = Array.from({ length: 60 }, (_, i): [string, number] => [
      new Date(Date.UTC(2025, 0, 5 + i * 7)).toISOString().slice(0, 10),
      100 + (i % 2),
    ]);
    const r = suggestAdds(base, { MID: { weeks } }, { target: 0.025, prefer: 'swing' });
    expect(r.adds[0].symbol).toBe('MID');
    expect(r.noHistory).toEqual(['HIGH']);
  });

  it('says when nothing held yields enough', () => {
    const r = suggestAdds(base, {}, { target: 0.1, prefer: 'yield' });
    expect(r).toMatchObject({ adds: [], candidates: 0, reached: false });
  });

  it('adds toward a yearly income, best yield first', () => {
    // 180 now; 120 more at 6% takes 2,000.
    const r = suggestAdds(base, {}, { income: 300, prefer: 'yield' });
    expect(r.adds).toMatchObject([{ symbol: 'HIGH' }]);
    expect(r.spent).toBeCloseTo(2000, 0);
    expect(r.income).toBeCloseTo(300, 0);
    expect(r.reached).toBe(true);
  });

  it('gives a lower yield only what the limits make necessary', () => {
    const r = suggestAdds(base, {}, { income: 2000, prefer: 'yield', maxHolding: 0.5 });
    const by = Object.fromEntries(r.adds.map((a) => [a.symbol, a]));
    expect(by.HIGH.share).toBeCloseTo(0.5, 1);
    expect(by.MID.share).toBeGreaterThan(by.LOW?.share ?? 0);
    expect(r.reached).toBe(true);
  });

  it('splits from the start for an income', () => {
    const r = allocate(base, {}, { income: 500, prefer: 'yield', maxHolding: 0.5 });
    expect(r.rows.map((x) => [x.symbol, x.share])).toEqual([['HIGH', 0.5], ['MID', 0.5]]);
    expect(r.total).toBeCloseTo(10000);
    expect(r.have).toBe(10000);
    expect(r.dropped).toEqual(['LOW']);
    expect(r.rows.reduce((s, x) => s + x.income, 0)).toBeCloseTo(500);
  });

  it('gives no split the limits cannot fill', () => {
    const r = allocate(base, {}, { income: 500, prefer: 'yield', maxHolding: 0.2 });
    expect(r).toMatchObject({ complete: false, rows: [], blocked: ['the limit on one holding'] });
    expect(r.placed).toBeCloseTo(0.6);
  });

  it('lists what has not been looked up', () => {
    const cache: MarketCache = { MID: { earnings: { sector: 'ENERGY' } } };
    const gaps = missingData([...base, holding('NEW', 100, 1, { annualDividend: undefined })], cache);
    expect(gaps).toEqual({ figures: ['NEW'], companies: [], sectors: ['LOW', 'HIGH'], history: ['LOW', 'HIGH', 'MID'] });
  });

  it('matches the two ways sectors are named', () => {
    expect(sectorName('INFORMATION TECHNOLOGY')).toBe(sectorName('Technology'));
    expect(sectorName('MANUFACTURING')).toBeUndefined();
  });
});
