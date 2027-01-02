import { describe, expect, it } from 'vitest';
import { categoriesIn, filterHoldings, NO_FILTER, sortHoldings } from './holdingsView';

const list = [
  { id: '1', symbol: 'VTI', name: 'Total Market', shares: 1, price: 300, annualDividend: 3 },
  { id: '2', symbol: 'SCHD', name: 'Dividend Equity', shares: 100, price: 27 },
  { id: '3', symbol: 'ZZZ', stock: false, shares: 5, annualDividend: 2 },
];
const symbols = (h: typeof list | ReturnType<typeof filterHoldings>) => h.map((x) => x.symbol);

describe('holdings filter', () => {
  it('matches symbol or name, ignoring case', () => {
    expect(symbols(filterHoldings(list, { ...NO_FILTER, text: 'dividend' }))).toEqual(['SCHD']);
  });
  it('filters by category and by missing figures', () => {
    expect(symbols(filterHoldings(list, { ...NO_FILTER, category: 'none' }))).toEqual(['ZZZ']);
    expect(symbols(filterHoldings(list, { ...NO_FILTER, missing: 'dividend' }))).toEqual(['SCHD']);
    expect(categoriesIn(list)).toEqual(['us', 'dividend', 'none']);
  });
});

describe('holdings sort', () => {
  it('keeps blanks last in both directions', () => {
    expect(symbols(sortHoldings(list, { key: 'value', descending: false }))).toEqual(['VTI', 'SCHD', 'ZZZ']);
    expect(symbols(sortHoldings(list, { key: 'value', descending: true }))).toEqual(['SCHD', 'VTI', 'ZZZ']);
  });
  it('sorts by symbol, and leaves the order alone without a sort', () => {
    expect(symbols(sortHoldings(list, { key: 'symbol', descending: false }))).toEqual(['SCHD', 'VTI', 'ZZZ']);
    expect(sortHoldings(list, undefined)).toBe(list);
  });
});
