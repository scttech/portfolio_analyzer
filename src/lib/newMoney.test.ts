import { describe, expect, it } from 'vitest';
import type { Mix } from './allocation';
import type { Category } from './categories';
import { applyPurchases, candidates, purchases, type Fund } from './newMoney';
import type { Holding } from './types';

const values: Mix = { us: 6000, dividend: 1000, intl: 1000, reit: 0, bonds: 2000, cash: 0 };
const mix: Mix = { us: 40, dividend: 25, intl: 15, reit: 0, bonds: 20, cash: 0 };
const fund = (symbol: string, price?: number, yieldPct?: number): Fund => ({ symbol, price, yieldPct });
const funds: Record<Category, Fund> = {
  us: fund('VTI', 300, 1),
  dividend: fund('SCHD', 30, 4),
  intl: fund('VXUS', 70, 3),
  reit: fund('VNQ', 90, 4),
  bonds: fund('BND', 75, 4),
  cash: fund('SPAXX', 1, 3.5),
};

describe('new money', () => {
  it('fills the categories below target without selling', () => {
    const { list, leftover } = purchases(2000, values, mix, funds);
    expect(list.map((p) => p.symbol)).toEqual(['SCHD', 'VXUS', 'BND']);
    expect(list.reduce((s, p) => s + p.amount, 0)).toBeCloseTo(2000, 1);
    expect(leftover).toBeLessThan(0.05);
    expect(list[0].shares).toBeCloseTo(list[0].amount / 30);
  });

  it('tilts toward yield when favoring income', () => {
    const toMix = purchases(1000, values, mix, funds).list;
    const toIncome = purchases(1000, values, mix, funds, { aim: 'income' }).list;
    const income = (rows: typeof toMix) => rows.reduce((s, p) => s + p.yearlyIncome, 0);
    expect(income(toIncome)).toBeGreaterThan(income(toMix));
    // Still nothing into a category already over target.
    expect(toIncome.map((p) => p.symbol)).not.toContain('VTI');
  });

  it('buys whole shares and reports what is left', () => {
    const { list, leftover } = purchases(1000, values, mix, funds, { wholeShares: true });
    expect(list.every((p) => Number.isInteger(p.shares))).toBe(true);
    expect(list.reduce((s, p) => s + p.amount, 0) + leftover).toBeCloseTo(1000);
  });

  it('adds purchases to a copy of the holdings', () => {
    const holdings: Holding[] = [{ id: '1', symbol: 'SCHD', shares: 10, price: 30 }];
    const next = applyPurchases(holdings, [
      { symbol: 'SCHD', category: 'dividend', amount: 300, price: 31, yearlyIncome: 0, assumed: false },
      { symbol: 'BND', category: 'bonds', amount: 150, yearlyIncome: 0, assumed: true },
    ]);
    expect(holdings[0].shares).toBe(10);
    expect(next[0].shares).toBe(20);
    expect(next[1]).toMatchObject({ symbol: 'BND', shares: 0, targetAmount: 150 });
  });

  it('offers your own funds first, not your stocks', () => {
    const holdings: Holding[] = [
      { id: '1', symbol: 'DGRO', shares: 10, price: 60 },
      { id: '2', symbol: 'KO', shares: 100, price: 60, category: 'dividend' },
    ];
    expect(candidates('dividend', holdings).owned).toEqual(['DGRO']);
    expect(candidates('dividend', holdings).all[0]).toBe('DGRO');
  });
});
