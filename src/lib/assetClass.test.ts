import { describe, expect, it } from 'vitest';
import { ASSET_CLASS_KEYS, assetAllocation, assetClassOf } from './assetClass';
import { CATEGORY_KEYS } from './categories';

describe('asset classes', () => {
  it('puts every category in one of the five classes', () => {
    for (const k of CATEGORY_KEYS) expect(ASSET_CLASS_KEYS).toContain(assetClassOf(k));
    expect(assetClassOf('reit')).toBe('domestic');
    expect(assetClassOf('dividend')).toBe('domestic');
    expect(assetClassOf('intl')).toBe('foreign');
    expect(assetClassOf('cash')).toBe('short');
  });

  it('adds up dollars and percentages by class', () => {
    const a = assetAllocation([
      { id: '1', symbol: 'VTI', shares: 10, price: 100 }, // domestic 1000
      { id: '2', symbol: 'SCHD', shares: 5, price: 100 }, // domestic 500
      { id: '3', symbol: 'VXUS', shares: 2, price: 100 }, // foreign 200
      { id: '4', symbol: 'BND', shares: 2, price: 100 }, // bonds 200
      { id: '5', symbol: 'SPAXX', shares: 100, price: 1, cash: true }, // short term 100
    ]);
    expect(a.values).toEqual({ domestic: 1500, foreign: 200, bonds: 200, short: 100, other: 0 });
    expect(a.total).toBe(2000);
    expect(a.percents.domestic).toBeCloseTo(75);
    expect(a.percents.short).toBeCloseTo(5);
    expect(Object.values(a.percents).reduce((s, n) => s + n, 0)).toBeCloseTo(100);
  });

  it('counts individual stocks with no category as stock', () => {
    const a = assetAllocation([
      { id: '1', symbol: 'NVDA', shares: 1, price: 100, name: 'NVIDIA CORPORATION COM' },
      { id: '2', symbol: 'TSM', shares: 1, price: 40, name: 'TAIWAN SEMICONDUCTOR SPON ADS' },
      { id: '3', symbol: 'ASML', shares: 1, price: 60, category: 'us' },
      { id: '4', symbol: 'MINE', shares: 1, price: 25, stock: false },
    ]);
    expect(a.values).toMatchObject({ domestic: 160, foreign: 40, other: 25 });
    expect(a.uncategorized).toEqual(['MINE']);
  });

  it('counts unrecognized funds as Other and skips unpriced holdings', () => {
    const a = assetAllocation([
      { id: '1', symbol: 'ZZZ', shares: 1, price: 50, name: 'SOME INCOME ETF' },
      { id: '2', symbol: 'ZZZ2', shares: 1, price: 50, category: 'bonds' },
      { id: '3', symbol: 'NOPRICE', shares: 5 },
    ]);
    expect(a.values.other).toBe(50);
    expect(a.values.bonds).toBe(50);
    expect(a).toMatchObject({ total: 100, uncategorized: ['ZZZ'], unpriced: 1 });
  });

  it('has no percentages for an empty portfolio', () => {
    const a = assetAllocation([]);
    expect(a.total).toBe(0);
    expect(Object.values(a.percents).every((n) => n === 0)).toBe(true);
  });
});
