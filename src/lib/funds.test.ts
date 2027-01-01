import { describe, expect, it } from 'vitest';
import { isMoneyMarket } from './cash';
import { CATEGORY_KEYS, categoryOf, examplesFor, PROVIDERS, type Provider } from './categories';
import type { Mix } from './allocation';
import { isStock, swapStocks } from './funds';

const h = (symbol: string, extra = {}) => ({ id: symbol, symbol, shares: 10, price: 10, ...extra });
const mix = { ...Object.fromEntries(CATEGORY_KEYS.map((k) => [k, 0])), us: 50, dividend: 50 } as Mix;

describe('stock or fund', () => {
  it('recognizes funds by symbol or name, and lets the user decide', () => {
    expect(isStock(h('KO'))).toBe(true);
    expect(isStock(h('O'))).toBe(true);
    expect(isStock(h('FDVV'))).toBe(false);
    expect(isStock(h('FCNTX'))).toBe(false);
    expect(isStock(h('QQQI', { name: 'NEOS NASDAQ 100 ETF' }))).toBe(false);
    expect(isStock(h('KO', { stock: false }))).toBe(false);
  });
});

describe('moving stocks into funds', () => {
  it('spreads stock value toward the mix and keeps funds', () => {
    const result = swapStocks([h('VTI'), h('KO', { costPerShare: 6, annualDividend: 1 }), h('PEP', { price: undefined })], mix);
    expect(result.keep.map((x) => x.symbol)).toEqual(['VTI', 'PEP']);
    expect(result).toMatchObject({ value: 100, gain: 40, income: 10, unpriced: 1, noCost: 0 });
    expect(result.amounts.dividend).toBe(100);
    expect(result.amounts.us).toBe(0);
  });
});

describe('fund preference', () => {
  it('lists Fidelity ETFs first when asked', () => {
    expect(examplesFor('dividend', 'fidelity')[0]).toBe('FDVV');
    expect(examplesFor('dividend', 'any')[0]).toBe('SCHD');
    expect(examplesFor('bonds', 'fidelity')).toContain('BND');
  });
});

describe('fund families', () => {
  const families = Object.entries(PROVIDERS);

  it('puts each family first in every category, with funds the app can place there', () => {
    for (const [key, family] of families) {
      for (const category of CATEGORY_KEYS) {
        const symbols = family.funds[category];
        expect(examplesFor(category, key as Provider)[0]).toBe(symbols[0]);
        for (const symbol of symbols) {
          expect([symbol, categoryOf({ symbol, cash: category === 'cash' })]).toEqual([symbol, category]);
        }
      }
    }
  });

  it('knows which of their cash funds are money markets', () => {
    for (const symbol of ['SPAXX', 'VMFXX', 'VUSXX', 'SWVXX']) expect(isMoneyMarket(symbol)).toBe(true);
    // Treasury bill ETFs are priced like any other fund.
    for (const symbol of ['SGOV', 'BIL']) expect(isMoneyMarket(symbol)).toBe(false);
  });

  it('treats a saved choice it does not know as no preference', () => {
    expect(examplesFor('us', 'gone' as Provider)).toEqual(examplesFor('us'));
  });
});
